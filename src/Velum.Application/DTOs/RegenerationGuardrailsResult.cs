namespace Velum.Application.DTOs;

/// <summary>
/// Result of a regeneration guardrails check.
/// Indicates whether regeneration is allowed and provides clear rejection reasons.
/// </summary>
public record RegenerationGuardrailsResult
{
    /// <summary>
    /// Whether the regeneration request is allowed to proceed.
    /// </summary>
    public required bool IsAllowed { get; init; }
    
    /// <summary>
    /// Human-readable reason why regeneration was blocked.
    /// Null if IsAllowed is true.
    /// </summary>
    public string? RejectionReason { get; init; }
    
    /// <summary>
    /// Machine-readable rejection code for API responses.
    /// Null if IsAllowed is true.
    /// </summary>
    public RejectionCode? Code { get; init; }
    
    /// <summary>
    /// Additional context about the rejection (e.g., retry-after time).
    /// </summary>
    public Dictionary<string, object>? Metadata { get; init; }

    /// <summary>
    /// Creates a successful (allowed) result.
    /// </summary>
    public static RegenerationGuardrailsResult Allowed() => new()
    {
        IsAllowed = true
    };

    /// <summary>
    /// Creates a rejected result with reason and code.
    /// </summary>
    public static RegenerationGuardrailsResult Rejected(
        RejectionCode code,
        string reason,
        Dictionary<string, object>? metadata = null) => new()
    {
        IsAllowed = false,
        Code = code,
        RejectionReason = reason,
        Metadata = metadata
    };
}

/// <summary>
/// Machine-readable codes for regeneration rejection reasons.
/// </summary>
public enum RejectionCode
{
    /// <summary>
    /// A pending or processing job already exists for this conversation.
    /// </summary>
    JobAlreadyPending,
    
    /// <summary>
    /// Conversation-level rate limit exceeded (too soon since last regeneration).
    /// </summary>
    ConversationRateLimitExceeded,
    
    /// <summary>
    /// User-level rate limit exceeded (too many regenerations across all conversations).
    /// </summary>
    UserRateLimitExceeded
}
