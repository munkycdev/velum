namespace Velum.Domain.Entities;

/// <summary>
/// Represents the lifecycle status of a summarization job.
/// </summary>
public enum SummarizationJobStatus
{
    /// <summary>
    /// Job is waiting to be processed.
    /// </summary>
    Pending = 0,

    /// <summary>
    /// Job is currently being processed by a worker.
    /// </summary>
    Processing = 1,

    /// <summary>
    /// Job completed successfully.
    /// </summary>
    Completed = 2,

    /// <summary>
    /// Job failed after exhausting retry attempts.
    /// </summary>
    Failed = 3
}
