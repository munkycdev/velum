namespace Velum.Domain.Entities;

/// <summary>
/// Represents a queued request to generate or regenerate a conversation summary.
/// Jobs are processed asynchronously by background workers.
/// 
/// This implements a simple database-backed queue pattern:
/// - Jobs are created with Pending status
/// - Workers claim jobs by transitioning to Processing
/// - On success, jobs transition to Completed
/// - On failure, RetryCount increments; after max retries, status becomes Failed
/// </summary>
public class SummarizationJob
{
    public Guid JobId { get; set; }
    public Guid ConversationId { get; set; }
    public Guid UserId { get; set; }
    
    /// <summary>
    /// Current status of the job.
    /// </summary>
    public SummarizationJobStatus Status { get; set; }
    
    /// <summary>
    /// Why this job was created.
    /// Examples: "New messages added", "Conversation created", "User requested regeneration"
    /// </summary>
    public required string Reason { get; set; }
    
    /// <summary>
    /// Number of times this job has been attempted.
    /// </summary>
    public int RetryCount { get; set; }
    
    /// <summary>
    /// Maximum number of retry attempts before marking as Failed.
    /// </summary>
    public int MaxRetries { get; set; } = 3;
    
    /// <summary>
    /// Error message from the most recent failed attempt, if any.
    /// </summary>
    public string? LastError { get; set; }
    
    /// <summary>
    /// When this job was created (UTC).
    /// </summary>
    public DateTime CreatedAtUtc { get; set; }
    
    /// <summary>
    /// When this job was last updated (UTC).
    /// Used for distributed locking - stale Processing jobs can be reclaimed.
    /// </summary>
    public DateTime UpdatedAtUtc { get; set; }
    
    /// <summary>
    /// When processing started (UTC). Null if not yet started.
    /// </summary>
    public DateTime? StartedAtUtc { get; set; }
    
    /// <summary>
    /// When processing completed (UTC). Null if not yet completed.
    /// </summary>
    public DateTime? CompletedAtUtc { get; set; }
    
    /// <summary>
    /// Duration of job processing in milliseconds.
    /// Null if job hasn't completed or failed.
    /// Measured from StartedAtUtc to CompletedAtUtc.
    /// </summary>
    public int? ProcessingDurationMs { get; set; }

    // Navigation properties
    public Conversation? Conversation { get; set; }

    /// <summary>
    /// Creates a new pending summarization job.
    /// </summary>
    public static SummarizationJob Create(Guid conversationId, Guid userId, string reason)
    {
        var now = DateTime.UtcNow;
        return new SummarizationJob
        {
            JobId = Guid.NewGuid(),
            ConversationId = conversationId,
            UserId = userId,
            Status = SummarizationJobStatus.Pending,
            Reason = reason,
            RetryCount = 0,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
    }

    /// <summary>
    /// Marks the job as being processed.
    /// </summary>
    public void MarkProcessing()
    {
        Status = SummarizationJobStatus.Processing;
        StartedAtUtc = DateTime.UtcNow;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    /// <summary>
    /// Marks the job as successfully completed.
    /// Calculates and stores processing duration if StartedAtUtc is set.
    /// </summary>
    public void MarkCompleted()
    {
        var completedAt = DateTime.UtcNow;
        Status = SummarizationJobStatus.Completed;
        CompletedAtUtc = completedAt;
        UpdatedAtUtc = completedAt;
        
        if (StartedAtUtc.HasValue)
        {
            ProcessingDurationMs = (int)(completedAt - StartedAtUtc.Value).TotalMilliseconds;
        }
    }

    /// <summary>
    /// Records a failure. If retries exhausted, marks as Failed; otherwise returns to Pending.
    /// On final failure, calculates and stores processing duration.
    /// </summary>
    public void RecordFailure(string error)
    {
        RetryCount++;
        LastError = error;
        var now = DateTime.UtcNow;
        UpdatedAtUtc = now;

        if (RetryCount >= MaxRetries)
        {
            Status = SummarizationJobStatus.Failed;
            CompletedAtUtc = now;
            
            if (StartedAtUtc.HasValue)
            {
                ProcessingDurationMs = (int)(now - StartedAtUtc.Value).TotalMilliseconds;
            }
        }
        else
        {
            // Return to pending for retry
            Status = SummarizationJobStatus.Pending;
            StartedAtUtc = null;
        }
    }

    /// <summary>
    /// Whether this job can be retried.
    /// </summary>
    public bool CanRetry => RetryCount < MaxRetries && Status != SummarizationJobStatus.Completed;
}
