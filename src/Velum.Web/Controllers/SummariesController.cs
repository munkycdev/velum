using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Velum.Application.DTOs;
using Velum.Application.Interfaces;
using Velum.Application.Services;

namespace Velum.Web.Controllers;

/// <summary>
/// Conversation summary endpoints.
/// Summaries are derived artifacts with full provenance tracking.
/// They describe what was discussed but are never authoritative over the source conversation.
/// </summary>
[ApiController]
[Route("api/conversations/{conversationId:guid}/summaries")]
[Authorize]
[Produces("application/json")]
public class SummariesController : ControllerBase
{
    private readonly IConversationService _conversationService;
    private readonly ISummaryRepository _summaryRepository;
    private readonly ISummarizationJobQueue _jobQueue;
    private readonly IRegenerationGuardrails _guardrails;
    private readonly IConversationRepository _conversationRepository;
    private readonly UserContext _userContext;

    public SummariesController(
        IConversationService conversationService,
        ISummaryRepository summaryRepository,
        ISummarizationJobQueue jobQueue,
        IRegenerationGuardrails guardrails,
        IConversationRepository conversationRepository,
        UserContext userContext)
    {
        _conversationService = conversationService;
        _summaryRepository = summaryRepository;
        _jobQueue = jobQueue;
        _guardrails = guardrails;
        _conversationRepository = conversationRepository;
        _userContext = userContext;
    }

    /// <summary>
    /// Gets the current (active) summary for a conversation.
    /// Returns 404 if no current summary exists.
    /// </summary>
    /// <param name="conversationId">The conversation ID.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The current summary with full provenance.</returns>
    [HttpGet("current")]
    [ProducesResponseType(typeof(SummaryResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetCurrentSummary(
        Guid conversationId,
        CancellationToken cancellationToken)
    {
        // Verify conversation exists and belongs to user
        var conversation = await _conversationService.GetConversationAsync(conversationId, cancellationToken);
        if (conversation is null)
        {
            return NotFound(new { message = "Conversation not found" });
        }

        var summary = await _summaryRepository.GetCurrentSummaryAsync(
            conversationId,
            _userContext.UserId,
            cancellationToken);

        if (summary is null)
        {
            return NotFound(new { message = "No current summary exists for this conversation" });
        }

        return Ok(SummaryResponse.FromEntity(summary));
    }

    /// <summary>
    /// Gets the summary history for a conversation, ordered by version descending.
    /// Includes all summaries: current, superseded, and invalidated.
    /// </summary>
    /// <param name="conversationId">The conversation ID.</param>
    /// <param name="limit">Maximum number of summaries to return (optional).</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>List of summary history items.</returns>
    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyList<SummaryHistoryItemResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetSummaryHistory(
        Guid conversationId,
        [FromQuery] int? limit = null,
        CancellationToken cancellationToken = default)
    {
        // Verify conversation exists and belongs to user
        var conversation = await _conversationService.GetConversationAsync(conversationId, cancellationToken);
        if (conversation is null)
        {
            return NotFound(new { message = "Conversation not found" });
        }

        var summaries = await _summaryRepository.GetSummaryHistoryAsync(
            conversationId,
            _userContext.UserId,
            limit,
            cancellationToken);

        var response = summaries.Select(SummaryHistoryItemResponse.FromEntity).ToList();
        return Ok(response);
    }

    /// <summary>
    /// Gets a specific summary by ID.
    /// </summary>
    /// <param name="conversationId">The conversation ID.</param>
    /// <param name="summaryId">The summary ID.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The summary with full provenance.</returns>
    [HttpGet("{summaryId:guid}")]
    [ProducesResponseType(typeof(SummaryResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetSummary(
        Guid conversationId,
        Guid summaryId,
        CancellationToken cancellationToken)
    {
        // Verify conversation exists and belongs to user
        var conversation = await _conversationService.GetConversationAsync(conversationId, cancellationToken);
        if (conversation is null)
        {
            return NotFound(new { message = "Conversation not found" });
        }

        // Get all summaries and find the requested one
        var summaries = await _summaryRepository.GetSummaryHistoryAsync(
            conversationId,
            _userContext.UserId,
            cancellationToken: cancellationToken);

        var summary = summaries.FirstOrDefault(s => s.SummaryId == summaryId);
        if (summary is null)
        {
            return NotFound(new { message = "Summary not found" });
        }

        return Ok(SummaryResponse.FromEntity(summary));
    }

    /// <summary>
    /// Triggers regeneration of the conversation summary.
    /// This invalidates the current summary (if any) and enqueues a new summarization job.
    /// Rate limited to prevent abuse: 60 seconds between requests per conversation, 10 requests per hour per user.
    /// </summary>
    /// <param name="conversationId">The conversation ID.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>Information about the enqueued regeneration job.</returns>
    [HttpPost("regenerate")]
    [ProducesResponseType(typeof(RegenerationResponse), StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> RegenerateSummary(
        Guid conversationId,
        CancellationToken cancellationToken)
    {
        // Verify conversation exists and belongs to user
        var conversation = await _conversationService.GetConversationAsync(conversationId, cancellationToken);
        if (conversation is null)
        {
            return NotFound(new { message = "Conversation not found" });
        }

        // Check regeneration guardrails (rate limiting, duplicate job detection)
        var guardrailsResult = await _guardrails.CheckRegenerationAllowedAsync(
            conversationId,
            _userContext.UserId,
            cancellationToken);

        if (!guardrailsResult.IsAllowed)
        {
            // Map rejection codes to HTTP status codes
            var statusCode = guardrailsResult.Code switch
            {
                RejectionCode.JobAlreadyPending => StatusCodes.Status409Conflict,
                RejectionCode.ConversationRateLimitExceeded => StatusCodes.Status429TooManyRequests,
                RejectionCode.UserRateLimitExceeded => StatusCodes.Status429TooManyRequests,
                _ => StatusCodes.Status400BadRequest
            };

            return StatusCode(statusCode, new 
            { 
                message = guardrailsResult.RejectionReason,
                code = guardrailsResult.Code.ToString(),
                metadata = guardrailsResult.Metadata
            });
        }

        // Invalidate current summary if one exists
        var invalidated = await _summaryRepository.InvalidateCurrentSummaryAsync(
            conversationId,
            _userContext.UserId,
            "User requested regeneration",
            cancellationToken);

        // Enqueue regeneration job
        var job = await _jobQueue.EnqueueAsync(
            conversationId,
            _userContext.UserId,
            "User requested regeneration",
            cancellationToken);
        
        // Record regeneration request timestamp for rate limiting
        await _conversationRepository.RecordRegenerationRequestAsync(
            conversationId, 
            _userContext.UserId, 
            cancellationToken);

        var message = invalidated is not null
            ? $"Previous summary (version {invalidated.Version}) invalidated. Regeneration job enqueued."
            : "Regeneration job enqueued.";

        return AcceptedAtAction(
            nameof(GetCurrentSummary),
            new { conversationId },
            new RegenerationResponse(
                job.JobId,
                conversationId,
                job.Status.ToString(),
                message));
    }
}
