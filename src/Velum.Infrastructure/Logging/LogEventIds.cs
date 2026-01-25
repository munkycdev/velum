using Microsoft.Extensions.Logging;

namespace Velum.Infrastructure.Logging;

/// <summary>
/// Centralized event IDs for structured logging.
/// Event ID ranges by component:
/// - 5000-5099: Background job processing
/// - 5100-5199: Summarization operations
/// - 5200-5299: Rate limiting and guardrails
/// </summary>
public static class LogEventIds
{
    // Background Job Processing (5000-5099)
    public static readonly EventId JobClaimed = new(5001, "JobClaimed");
    public static readonly EventId JobCompleted = new(5002, "JobCompleted");
    public static readonly EventId JobFailed = new(5003, "JobFailed");
    public static readonly EventId JobRetrying = new(5004, "JobRetrying");
    public static readonly EventId JobPermanentFailure = new(5005, "JobPermanentFailure");
    public static readonly EventId StaleJobReclaimed = new(5006, "StaleJobReclaimed");
    public static readonly EventId NoJobsAvailable = new(5007, "NoJobsAvailable");
    
    // Summarization Operations (5100-5199)
    public static readonly EventId SummaryGenerationStarted = new(5101, "SummaryGenerationStarted");
    public static readonly EventId SummaryGenerationCompleted = new(5102, "SummaryGenerationCompleted");
    public static readonly EventId SummaryPersisted = new(5103, "SummaryPersisted");
    public static readonly EventId SummaryInvalidated = new(5104, "SummaryInvalidated");
    public static readonly EventId MessageSelectionCompleted = new(5105, "MessageSelectionCompleted");
    
    // Rate Limiting and Guardrails (5200-5299)
    public static readonly EventId RegenerationAllowed = new(5201, "RegenerationAllowed");
    public static readonly EventId RegenerationRejected = new(5202, "RegenerationRejected");
    public static readonly EventId ConversationRateLimitHit = new(5203, "ConversationRateLimitHit");
    public static readonly EventId UserRateLimitHit = new(5204, "UserRateLimitHit");
    public static readonly EventId DuplicateJobDetected = new(5205, "DuplicateJobDetected");
}
