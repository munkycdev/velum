namespace Velum.Domain.Entities;

/// <summary>
/// Represents the lifecycle status of a conversation summary.
/// Summaries are append-only - once created, they transition through these states but are never deleted.
/// </summary>
public enum SummaryStatus
{
    /// <summary>
    /// The active, authoritative summary for the conversation.
    /// Only one summary per conversation may have this status.
    /// </summary>
    Current = 0,

    /// <summary>
    /// A previously current summary that has been replaced by a newer version.
    /// Retained for audit trail and history.
    /// </summary>
    Superseded = 1,

    /// <summary>
    /// A summary that has been marked invalid due to underlying message changes.
    /// The InvalidationReason field explains why.
    /// </summary>
    Invalidated = 2
}
