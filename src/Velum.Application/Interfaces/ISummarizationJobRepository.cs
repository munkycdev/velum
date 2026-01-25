using Velum.Domain.Entities;

namespace Velum.Application.Interfaces;

/// <summary>
/// Repository for summarization job persistence and retrieval.
/// Supports the database-backed queue pattern for background processing.
/// </summary>
public interface ISummarizationJobRepository
{
    /// <summary>
    /// Creates a new job.
    /// </summary>
    Task<SummarizationJob> CreateAsync(
        SummarizationJob job,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets a job by ID.
    /// </summary>
    Task<SummarizationJob?> GetByIdAsync(
        Guid jobId,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets any existing pending job for a conversation.
    /// Used to avoid duplicate job creation.
    /// </summary>
    Task<SummarizationJob?> GetPendingJobForConversationAsync(
        Guid conversationId,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Claims the next available pending job for processing.
    /// Atomically transitions the job from Pending to Processing.
    /// Returns null if no jobs are available.
    /// </summary>
    Task<SummarizationJob?> ClaimNextPendingJobAsync(
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Updates a job's status and metadata.
    /// </summary>
    Task UpdateAsync(
        SummarizationJob job,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Reclaims stale processing jobs that haven't been updated within the timeout period.
    /// This handles cases where a worker crashed mid-processing.
    /// </summary>
    /// <param name="staleThreshold">Jobs not updated since this time are considered stale.</param>
    /// <returns>Number of jobs reclaimed.</returns>
    Task<int> ReclaimStaleJobsAsync(
        DateTime staleThreshold,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Deletes completed jobs older than the specified age.
    /// Used for cleanup.
    /// </summary>
    Task<int> DeleteOldCompletedJobsAsync(
        DateTime olderThan,
        CancellationToken cancellationToken = default);
}
