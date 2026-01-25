using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Velum.Application.DTOs;
using Velum.Application.Interfaces;

namespace Velum.Web.Controllers;

/// <summary>
/// Conversation management endpoints - the primary thinking surface in Velum.
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
[Produces("application/json")]
public class ConversationsController : ControllerBase
{
    private readonly IConversationService _conversationService;

    public ConversationsController(IConversationService conversationService)
    {
        _conversationService = conversationService;
    }

    /// <summary>
    /// Creates a new conversation for the current user.
    /// </summary>
    /// <param name="request">The conversation creation request.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The created conversation.</returns>
    [HttpPost]
    [ProducesResponseType(typeof(ConversationResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> CreateConversation(
        [FromBody] CreateConversationRequest request,
        CancellationToken cancellationToken)
    {
        var conversation = await _conversationService.CreateConversationAsync(request.Title, cancellationToken);
        var response = ConversationResponse.FromEntity(conversation);
        
        return CreatedAtAction(
            nameof(GetConversation),
            new { id = conversation.ConversationId },
            response);
    }

    /// <summary>
    /// Gets recent conversations for the current user.
    /// </summary>
    /// <param name="limit">Maximum number of conversations to return (default: 20).</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>List of recent conversations ordered by last updated.</returns>
    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyList<ConversationResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetRecentConversations(
        [FromQuery] int limit = 20,
        CancellationToken cancellationToken = default)
    {
        var conversations = await _conversationService.GetRecentConversationsAsync(limit, cancellationToken);
        var response = conversations.Select(ConversationResponse.FromEntity).ToList();
        
        return Ok(response);
    }

    /// <summary>
    /// Gets a specific conversation by ID.
    /// </summary>
    /// <param name="id">The conversation ID.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The conversation details.</returns>
    [HttpGet("{id:guid}")]
    [ProducesResponseType(typeof(ConversationResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetConversation(
        Guid id,
        CancellationToken cancellationToken)
    {
        var conversation = await _conversationService.GetConversationAsync(id, cancellationToken);
        
        if (conversation is null)
        {
            return NotFound();
        }

        return Ok(ConversationResponse.FromEntity(conversation));
    }

    /// <summary>
    /// Updates a conversation's title.
    /// </summary>
    /// <param name="id">The conversation ID.</param>
    /// <param name="request">The update request containing the new title.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>No content on success.</returns>
    [HttpPatch("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> UpdateConversation(
        Guid id,
        [FromBody] UpdateConversationRequest request,
        CancellationToken cancellationToken)
    {
        var conversation = await _conversationService.GetConversationAsync(id, cancellationToken);
        
        if (conversation is null)
        {
            return NotFound();
        }

        await _conversationService.UpdateTitleAsync(id, request.Title, cancellationToken);
        
        return NoContent();
    }

    /// <summary>
    /// Deletes a conversation and all its messages.
    /// </summary>
    /// <param name="id">The conversation ID.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>No content on success.</returns>
    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> DeleteConversation(
        Guid id,
        CancellationToken cancellationToken)
    {
        var conversation = await _conversationService.GetConversationAsync(id, cancellationToken);
        
        if (conversation is null)
        {
            return NotFound();
        }

        await _conversationService.DeleteConversationAsync(id, cancellationToken);
        
        return NoContent();
    }

    /// <summary>
    /// Gets all messages for a conversation in sequence order.
    /// </summary>
    /// <param name="id">The conversation ID.</param>
    /// <param name="skip">Number of messages to skip (optional).</param>
    /// <param name="take">Maximum number of messages to return (optional).</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>List of messages in sequence order.</returns>
    [HttpGet("{id:guid}/messages")]
    [ProducesResponseType(typeof(IReadOnlyList<MessageResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetMessages(
        Guid id,
        [FromQuery] int? skip = null,
        [FromQuery] int? take = null,
        CancellationToken cancellationToken = default)
    {
        var conversation = await _conversationService.GetConversationAsync(id, cancellationToken);
        
        if (conversation is null)
        {
            return NotFound();
        }

        var messages = await _conversationService.GetMessagesAsync(id, skip, take, cancellationToken);
        var response = messages.Select(MessageResponse.FromEntity).ToList();
        
        return Ok(response);
    }

    /// <summary>
    /// Adds a user message to a conversation and gets an AI response.
    /// This is the primary interaction method - it persists the user message,
    /// generates an AI response, and persists the assistant's reply.
    /// </summary>
    /// <param name="id">The conversation ID.</param>
    /// <param name="request">The message content.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>Both the user message and AI response with metadata.</returns>
    [HttpPost("{id:guid}/messages")]
    [ProducesResponseType(typeof(ConversationExchangeResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> AddMessage(
        Guid id,
        [FromBody] AddMessageRequest request,
        CancellationToken cancellationToken)
    {
        var conversation = await _conversationService.GetConversationAsync(id, cancellationToken);
        
        if (conversation is null)
        {
            return NotFound();
        }

        var result = await _conversationService.AddUserMessageAndGetAIResponseAsync(
            id,
            request.Content,
            cancellationToken);

        var response = new ConversationExchangeResponse(
            MessageResponse.FromEntity(result.UserMessage),
            MessageResponse.FromEntity(result.AssistantMessage),
            new AIMetadataResponse(
                result.AIMetadata.Model,
                result.AIMetadata.PromptTokens,
                result.AIMetadata.CompletionTokens));

        return CreatedAtAction(
            nameof(GetMessages),
            new { id },
            response);
    }
}
