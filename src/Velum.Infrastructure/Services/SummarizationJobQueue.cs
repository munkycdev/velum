using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;

namespace Velum.Infrastructure.Services;

/// <summary>
/// Service for enqueueing summarization jobs.
/// Handles deduplication - won't create duplicate pending jobs for the same conversation.
/// Uses both application-level check and database unique constraint for safety.
/// </summary>
public class SummarizationJobQueue : ISummarizationJobQueue
{
    private readonly ISummarizationJobRepository _jobRepository;
    private readonly ILogger<SummarizationJobQueue> _logger;

    public SummarizationJobQueue(
        ISummarizationJobRepository jobRepository,
        ILogger<SummarizationJobQueue> logger)
    {
        _jobRepository = jobRepository;
        _logger = logger;
    }

    public async Task<SummarizationJob> EnqueueAsync(
        Guid conversationId,
        Guid userId,
        string reason,
        CancellationToken cancellationToken = default)
    {
        // Check for existing pending job to avoid duplicates (fast path)
        var existingJob = await _jobRepository.GetPendingJobForConversationAsync(
            conversationId, cancellationToken);

        if (existingJob != null)
        {
            _logger.LogDebug(
                "Pending job {JobId} already exists for conversation {ConversationId}, skipping enqueue",
                existingJob.JobId, conversationId);
            return existingJob;
        }

        // Create new job
        var job = SummarizationJob.Create(conversationId, userId, reason);

        try
        {
            return await _jobRepository.CreateAsync(job, cancellationToken);
        }
        catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
        {
            // Race condition: another request created a pending job between our check and insert.
            // This is expected in high-concurrency scenarios. Fetch and return the existing job.
            _logger.LogDebug(
                "Concurrent enqueue detected for conversation {ConversationId}, fetching existing job",
                conversationId);

            var concurrentJob = await _jobRepository.GetPendingJobForConversationAsync(
                conversationId, cancellationToken);

            if (concurrentJob != null)
            {
                return concurrentJob;
            }

            // Shouldn't happen, but if it does, rethrow the original exception
            _logger.LogWarning(ex,
                "Unique constraint violation but no pending job found for conversation {ConversationId}",
                conversationId);
            throw;
        }
    }

    private static bool IsUniqueConstraintViolation(DbUpdateException ex)
    {
        // SQL Server unique constraint violation error number is 2601 or 2627
        // Check the inner exception message for these patterns
        var message = ex.InnerException?.Message ?? ex.Message;
        return message.Contains("unique", StringComparison.OrdinalIgnoreCase) ||
               message.Contains("duplicate", StringComparison.OrdinalIgnoreCase) ||
               message.Contains("2601") ||
               message.Contains("2627");
    }
}
