namespace Velum.Domain.Events;

/// <summary>
/// Raised when a new conversation is created.
/// </summary>
public class ConversationCreatedEvent : DomainEvent
{
    public required Guid ConversationId { get; init; }
    public required Guid UserId { get; init; }
    public string? Title { get; init; }
}
