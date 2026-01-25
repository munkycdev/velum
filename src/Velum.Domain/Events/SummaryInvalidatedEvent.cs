namespace Velum.Domain.Events;

/// <summary>
/// Raised when a conversation summary is invalidated due to source data changes.
/// This event triggers regeneration of the summary via background processing.
/// </summary>
public class SummaryInvalidatedEvent : DomainEvent
{
    public required Guid SummaryId { get; init; }
    public required Guid ConversationId { get; init; }
    public required Guid UserId { get; init; }
    public required string InvalidationReason { get; init; }
}
