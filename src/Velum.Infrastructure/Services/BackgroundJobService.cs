using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Velum.Application.Interfaces;
using Velum.Infrastructure.Logging;

namespace Velum.Infrastructure.Services;

/// <summary>
/// Configuration options for the background job service.
/// </summary>
public class BackgroundJobOptions
{
    /// <summary>
    /// How often to poll for new jobs (default: 5 seconds).
    /// </summary>
    public TimeSpan PollingInterval { get; set; } = TimeSpan.FromSeconds(5);

    /// <summary>
    /// How long a processing job can run before being considered stale (default: 5 minutes).
    /// </summary>
    public TimeSpan StaleJobThreshold { get; set; } = TimeSpan.FromMinutes(5);

    /// <summary>
    /// How often to check for and reclaim stale jobs (default: 1 minute).
    /// </summary>
    public TimeSpan StaleJobCheckInterval { get; set; } = TimeSpan.FromMinutes(1);

    /// <summary>
    /// How old completed jobs must be before deletion (default: 7 days).
    /// </summary>
    public TimeSpan CompletedJobRetention { get; set; } = TimeSpan.FromDays(7);
}

/// <summary>
/// Background service that polls for and processes summarization jobs.
/// Runs as a hosted service within the ASP.NET Core application.
/// </summary>
public class BackgroundJobService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<BackgroundJobService> _logger;
    private readonly BackgroundJobOptions _options;
    private DateTime _lastStaleCheck = DateTime.MinValue;

    public BackgroundJobService(
        IServiceScopeFactory scopeFactory,
        ILogger<BackgroundJobService> logger,
        IOptions<BackgroundJobOptions> options)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _options = options.Value;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Background job service starting");

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessJobsAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Normal shutdown
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error in background job processing loop");
            }

            await Task.Delay(_options.PollingInterval, stoppingToken);
        }

        _logger.LogInformation("Background job service stopping");
    }

    private async Task ProcessJobsAsync(CancellationToken stoppingToken)
    {
        using var scope = _scopeFactory.CreateScope();
        var jobRepository = scope.ServiceProvider.GetRequiredService<ISummarizationJobRepository>();
        var jobHandler = scope.ServiceProvider.GetRequiredService<ISummarizationJobHandler>();

        // Periodically check for stale jobs
        if (DateTime.UtcNow - _lastStaleCheck > _options.StaleJobCheckInterval)
        {
            await ReclaimStaleJobsAsync(jobRepository, stoppingToken);
            _lastStaleCheck = DateTime.UtcNow;
        }

        // Try to claim and process a job
        var job = await jobRepository.ClaimNextPendingJobAsync(stoppingToken);

        if (job == null)
        {
            _logger.LogDebug(LogEventIds.NoJobsAvailable, "No pending jobs available");
            return;
        }

        _logger.LogInformation(
            LogEventIds.JobClaimed,
            "Claimed job {JobId} for conversation {ConversationId}, attempt {RetryCount}",
            job.JobId, job.ConversationId, job.RetryCount + 1);

        try
        {
            await jobHandler.HandleAsync(job, stoppingToken);
            
            job.MarkCompleted();
            await jobRepository.UpdateAsync(job, stoppingToken);

            _logger.LogInformation(
                LogEventIds.JobCompleted,
                "Job {JobId} completed successfully in {DurationMs}ms",
                job.JobId, job.ProcessingDurationMs);
        }
        catch (Exception ex)
        {
            _logger.LogError(
                LogEventIds.JobFailed,
                ex,
                "Job {JobId} failed on attempt {RetryCount}: {Error}",
                job.JobId, job.RetryCount + 1, ex.Message);

            job.RecordFailure(ex.Message);
            await jobRepository.UpdateAsync(job, stoppingToken);

            if (job.Status == Domain.Entities.SummarizationJobStatus.Failed)
            {
                _logger.LogWarning(
                    LogEventIds.JobPermanentFailure,
                    "Job {JobId} has exhausted all retries and is marked as failed",
                    job.JobId);
            }
            else
            {
                _logger.LogInformation(
                    LogEventIds.JobRetrying,
                    "Job {JobId} will be retried (attempt {NextAttempt} of {MaxRetries})",
                    job.JobId, job.RetryCount + 1, job.MaxRetries);
            }
        }
    }

    private async Task ReclaimStaleJobsAsync(
        ISummarizationJobRepository jobRepository,
        CancellationToken stoppingToken)
    {
        var threshold = DateTime.UtcNow - _options.StaleJobThreshold;
        var reclaimed = await jobRepository.ReclaimStaleJobsAsync(threshold, stoppingToken);

        if (reclaimed > 0)
        {
            _logger.LogWarning(
                LogEventIds.StaleJobReclaimed,
                "Reclaimed {Count} stale processing jobs",
                reclaimed);
        }
    }
}
