using Microsoft.Extensions.Logging;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Logging;

namespace Velum.Infrastructure.Services;

/// <summary>
/// Handles the processing of summarization jobs.
/// Orchestrates fetching messages, generating summary, and persisting results.
/// </summary>
public class SummarizationJobHandler : ISummarizationJobHandler
{
    private readonly IConversationRepository _conversationRepository;
    private readonly ISummaryRepository _summaryRepository;
    private readonly ISummarizationService _summarizationService;
    private readonly ILogger<SummarizationJobHandler> _logger;

    public SummarizationJobHandler(
        IConversationRepository conversationRepository,
        ISummaryRepository summaryRepository,
        ISummarizationService summarizationService,
        ILogger<SummarizationJobHandler> logger)
    {
        _conversationRepository = conversationRepository;
        _summaryRepository = summaryRepository;
        _summarizationService = summarizationService;
        _logger = logger;
    }

    public async Task<ConversationSummary?> HandleAsync(
        SummarizationJob job,
        CancellationToken cancellationToken = default)
    {
        _logger.LogInformation(
            LogEventIds.SummaryGenerationStarted,
            "Processing summarization job {JobId} for conversation {ConversationId}",
            job.JobId, job.ConversationId);

        // Fetch all messages for the conversation
        var messages = await _conversationRepository.GetMessagesAsync(
            job.ConversationId,
            job.UserId,
            cancellationToken: cancellationToken);

        if (messages.Count == 0)
        {
            _logger.LogWarning(
                "Conversation {ConversationId} has no messages, skipping summarization",
                job.ConversationId);
            return null;
        }

        // Generate the summary
        var request = new SummarizationRequest(job.ConversationId, messages);
        var result = await _summarizationService.GenerateSummaryAsync(request, cancellationToken);

        _logger.LogInformation(
            LogEventIds.SummaryGenerationCompleted,
            "Generated summary for conversation {ConversationId} using model {Model}, {MessageCount} messages, {SummaryLength} chars",
            job.ConversationId, result.ModelIdentifier, result.SourceMessageIds.Count, result.SummaryText.Length);

        // Persist the summary (this handles superseding any existing current summary)
        var summary = await _summaryRepository.CreateSummaryAsync(
            job.ConversationId,
            job.UserId,
            result.SummaryText,
            result.ModelIdentifier,
            result.SourceMessageIds,
            job.JobId,
            cancellationToken);

        _logger.LogInformation(
            LogEventIds.SummaryPersisted,
            "Persisted summary {SummaryId} version {Version} for conversation {ConversationId}",
            summary.SummaryId, summary.Version, job.ConversationId);

        return summary;
    }
}
