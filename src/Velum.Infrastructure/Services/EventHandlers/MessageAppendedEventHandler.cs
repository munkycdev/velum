using Microsoft.Extensions.Logging;
using Velum.Application.Interfaces;
using Velum.Domain.Events;

namespace Velum.Infrastructure.Services.EventHandlers;

/// <summary>
/// Handles MessageAppendedEvent by invalidating the current summary
/// and enqueueing a regeneration job.
/// </summary>
public class MessageAppendedEventHandler : IDomainEventHandler<MessageAppendedEvent>
{
    private readonly ISummaryRepository _summaryRepository;
    private readonly ISummarizationJobQueue _jobQueue;
    private readonly ILogger<MessageAppendedEventHandler> _logger;

    public MessageAppendedEventHandler(
        ISummaryRepository summaryRepository,
        ISummarizationJobQueue jobQueue,
        ILogger<MessageAppendedEventHandler> logger)
    {
        _summaryRepository = summaryRepository;
        _jobQueue = jobQueue;
        _logger = logger;
    }

    public async Task HandleAsync(MessageAppendedEvent domainEvent, CancellationToken cancellationToken = default)
    {
        _logger.LogDebug(
            "Handling MessageAppendedEvent for conversation {ConversationId}, message {MessageId}",
            domainEvent.ConversationId, domainEvent.MessageId);

        // Invalidate the current summary (if one exists)
        var invalidated = await _summaryRepository.InvalidateCurrentSummaryAsync(
            domainEvent.ConversationId,
            domainEvent.UserId,
            $"New message added (sequence {domainEvent.SequenceNumber})",
            cancellationToken);

        if (invalidated != null)
        {
            _logger.LogInformation(
                "Invalidated summary {SummaryId} for conversation {ConversationId} due to new message",
                invalidated.SummaryId, domainEvent.ConversationId);
        }

        // Enqueue a regeneration job
        var job = await _jobQueue.EnqueueAsync(
            domainEvent.ConversationId,
            domainEvent.UserId,
            $"New message added (sequence {domainEvent.SequenceNumber})",
            cancellationToken);

        _logger.LogInformation(
            "Enqueued summarization job {JobId} for conversation {ConversationId}",
            job.JobId, domainEvent.ConversationId);
    }
}
