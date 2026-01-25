using Velum.Domain.Entities;

namespace Velum.Application.Interfaces;

/// <summary>
/// Interface for enqueueing summarization jobs.
/// Jobs are processed asynchronously by background workers.
/// </summary>
public interface ISummarizationJobQueue
{
    /// <summary>
    /// Enqueues a new summarization job for a conversation.
    /// If a pending job already exists for this conversation, returns the existing job.
    /// </summary>
    /// <param name="conversationId">The conversation to summarize.</param>
    /// <param name="userId">The user who owns the conversation.</param>
    /// <param name="reason">Why this job was created.</param>
    /// <returns>The created or existing job.</returns>
    Task<SummarizationJob> EnqueueAsync(
        Guid conversationId,
        Guid userId,
        string reason,
        CancellationToken cancellationToken = default);
}
