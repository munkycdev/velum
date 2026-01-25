using Velum.Domain.Entities;

namespace Velum.Domain.Events;

/// <summary>
/// Raised when a message is appended to a conversation.
/// </summary>
public class MessageAppendedEvent : DomainEvent
{
    public required Guid ConversationId { get; init; }
    public required Guid UserId { get; init; }
    public required Guid MessageId { get; init; }
    public required int SequenceNumber { get; init; }
    public required MessageRole Role { get; init; }
}
