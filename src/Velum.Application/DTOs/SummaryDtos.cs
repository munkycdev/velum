using Velum.Domain.Entities;

namespace Velum.Application.DTOs;

// ============================================
// Summary DTOs
// ============================================

/// <summary>
/// Response representing a conversation summary.
/// Summaries are derived artifacts - they describe what was discussed
/// but are never authoritative over the source conversation.
/// </summary>
public record SummaryResponse(
    Guid SummaryId,
    Guid ConversationId,
    string Content,
    int Version,
    string Status,
    string ModelIdentifier,
    DateTime CreatedAtUtc,
    DateTime? InvalidatedAtUtc,
    string? InvalidationReason,
    IReadOnlyList<Guid> SourceMessageIds
)
{
    public static SummaryResponse FromEntity(ConversationSummary summary) => new(
        summary.SummaryId,
        summary.ConversationId,
        summary.Content,
        summary.Version,
        summary.Status.ToString(),
        summary.ModelIdentifier,
        summary.CreatedAtUtc,
        summary.InvalidatedAtUtc,
        summary.InvalidationReason,
        summary.MessageReferences.OrderBy(r => r.SequenceOrder).Select(r => r.MessageId).ToList()
    );
}

/// <summary>
/// Brief summary response for history listings (excludes full provenance).
/// </summary>
public record SummaryHistoryItemResponse(
    Guid SummaryId,
    int Version,
    string Status,
    string ModelIdentifier,
    DateTime CreatedAtUtc,
    DateTime? InvalidatedAtUtc,
    string? InvalidationReason,
    int SourceMessageCount
)
{
    public static SummaryHistoryItemResponse FromEntity(ConversationSummary summary) => new(
        summary.SummaryId,
        summary.Version,
        summary.Status.ToString(),
        summary.ModelIdentifier,
        summary.CreatedAtUtc,
        summary.InvalidatedAtUtc,
        summary.InvalidationReason,
        summary.MessageReferences.Count
    );
}

/// <summary>
/// Response when a summary regeneration is triggered.
/// </summary>
public record RegenerationResponse(
    Guid JobId,
    Guid ConversationId,
    string Status,
    string Message
);
