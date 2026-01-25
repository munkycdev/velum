using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;

namespace Velum.Infrastructure.Repositories;

public class SummarizationJobRepository : ISummarizationJobRepository
{
    private readonly VelumDbContext _context;
    private readonly ILogger<SummarizationJobRepository> _logger;

    public SummarizationJobRepository(VelumDbContext context, ILogger<SummarizationJobRepository> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<SummarizationJob> CreateAsync(
        SummarizationJob job,
        CancellationToken cancellationToken = default)
    {
        _context.SummarizationJobs.Add(job);
        await _context.SaveChangesAsync(cancellationToken);
        return job;
    }

    public async Task<SummarizationJob?> GetByIdAsync(
        Guid jobId,
        CancellationToken cancellationToken = default)
    {
        return await _context.SummarizationJobs
            .FirstOrDefaultAsync(j => j.JobId == jobId, cancellationToken);
    }

    public async Task<SummarizationJob?> GetPendingJobForConversationAsync(
        Guid conversationId,
        CancellationToken cancellationToken = default)
    {
        return await _context.SummarizationJobs
            .Where(j => j.ConversationId == conversationId && j.Status == SummarizationJobStatus.Pending)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<SummarizationJob?> ClaimNextPendingJobAsync(
        CancellationToken cancellationToken = default)
    {
        // Atomic claim using optimistic concurrency:
        // 1. Find oldest pending job
        // 2. Attempt to update it with WHERE Status = Pending
        // 3. If DbUpdateConcurrencyException or no rows affected, retry with next job
        
        const int maxRetries = 5;
        
        for (int attempt = 0; attempt < maxRetries; attempt++)
        {
            // Find candidate - skip jobs we've already tried this round
            var candidates = await _context.SummarizationJobs
                .Where(j => j.Status == SummarizationJobStatus.Pending)
                .OrderBy(j => j.CreatedAtUtc)
                .Take(maxRetries) // Get a few candidates in case of contention
                .ToListAsync(cancellationToken);

            if (candidates.Count == 0)
            {
                return null;
            }

            foreach (var candidate in candidates)
            {
                try
                {
                    // Detach to avoid tracking conflicts
                    _context.Entry(candidate).State = EntityState.Detached;
                    
                    // Re-fetch with fresh state
                    var job = await _context.SummarizationJobs
                        .FirstOrDefaultAsync(j => j.JobId == candidate.JobId && j.Status == SummarizationJobStatus.Pending, 
                            cancellationToken);

                    if (job == null)
                    {
                        // Already claimed by another worker
                        continue;
                    }

                    // Claim it
                    job.MarkProcessing();
                    await _context.SaveChangesAsync(cancellationToken);
                    
                    _logger.LogDebug("Successfully claimed job {JobId}", job.JobId);
                    return job;
                }
                catch (DbUpdateConcurrencyException)
                {
                    // Another worker claimed this job, try the next one
                    _logger.LogDebug("Concurrency conflict claiming job {JobId}, trying next", candidate.JobId);
                    continue;
                }
            }
        }

        _logger.LogWarning("Failed to claim a job after {MaxRetries} attempts due to contention", maxRetries);
        return null;
    }

    public async Task UpdateAsync(
        SummarizationJob job,
        CancellationToken cancellationToken = default)
    {
        _context.SummarizationJobs.Update(job);
        await _context.SaveChangesAsync(cancellationToken);
    }

    public async Task<int> ReclaimStaleJobsAsync(
        DateTime staleThreshold,
        CancellationToken cancellationToken = default)
    {
        var staleJobs = await _context.SummarizationJobs
            .Where(j => j.Status == SummarizationJobStatus.Processing && j.UpdatedAtUtc < staleThreshold)
            .ToListAsync(cancellationToken);

        foreach (var job in staleJobs)
        {
            job.RecordFailure("Job processing timed out - reclaimed for retry");
        }

        if (staleJobs.Count > 0)
        {
            await _context.SaveChangesAsync(cancellationToken);
        }

        return staleJobs.Count;
    }

    public async Task<int> DeleteOldCompletedJobsAsync(
        DateTime olderThan,
        CancellationToken cancellationToken = default)
    {
        var oldJobs = await _context.SummarizationJobs
            .Where(j => (j.Status == SummarizationJobStatus.Completed || j.Status == SummarizationJobStatus.Failed)
                        && j.CompletedAtUtc < olderThan)
            .ToListAsync(cancellationToken);

        if (oldJobs.Count > 0)
        {
            _context.SummarizationJobs.RemoveRange(oldJobs);
            await _context.SaveChangesAsync(cancellationToken);
        }

        return oldJobs.Count;
    }
}
