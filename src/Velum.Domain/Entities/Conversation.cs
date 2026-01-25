using Velum.Domain.Events;

namespace Velum.Domain.Entities;

/// <summary>
/// Represents a conversation thread - the primary unit of thinking in Velum.
/// A conversation is always scoped to a single user and owns its messages.
/// This is an aggregate root that raises domain events for significant state changes.
/// </summary>
public class Conversation
{
    private readonly List<DomainEvent> _domainEvents = [];

    public Guid ConversationId { get; set; }
    public Guid UserId { get; set; }
    
    /// <summary>
    /// User-editable title. Null indicates no title has been set yet.
    /// May be auto-generated later based on conversation content.
    /// </summary>
    public string? Title { get; set; }
    
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    
    /// <summary>
    /// When a summary regeneration was last requested for this conversation (UTC).
    /// Used for conversation-level rate limiting to prevent regeneration spam.
    /// Null if no regeneration has been requested yet.
    /// </summary>
    public DateTime? LastRegenerationRequestedAtUtc { get; set; }

    // Navigation properties
    public User? User { get; set; }
    public ICollection<Message> Messages { get; set; } = [];
    public ICollection<ConversationSummary> Summaries { get; set; } = [];

    /// <summary>
    /// Domain events raised by this aggregate, pending dispatch.
    /// Events are dispatched after successful persistence.
    /// </summary>
    public IReadOnlyList<DomainEvent> DomainEvents => _domainEvents.AsReadOnly();

    /// <summary>
    /// Clears all pending domain events. Called after events have been dispatched.
    /// </summary>
    public void ClearDomainEvents() => _domainEvents.Clear();

    /// <summary>
    /// Creates a new conversation and raises ConversationCreatedEvent.
    /// </summary>
    public static Conversation Create(Guid userId, string? title)
    {
        var now = DateTime.UtcNow;
        var conversation = new Conversation
        {
            ConversationId = Guid.NewGuid(),
            UserId = userId,
            Title = title,
            CreatedAt = now,
            UpdatedAt = now
        };

        conversation._domainEvents.Add(new ConversationCreatedEvent
        {
            ConversationId = conversation.ConversationId,
            UserId = userId,
            Title = title
        });

        return conversation;
    }

    /// <summary>
    /// Creates a message within this conversation and raises MessageAppendedEvent.
    /// The message is added to the Messages collection and the conversation's UpdatedAt is updated.
    /// </summary>
    /// <param name="sequenceNumber">The sequence number for this message (caller must determine this).</param>
    /// <param name="role">The role of the message sender.</param>
    /// <param name="content">The message content.</param>
    /// <returns>The created message.</returns>
    public Message AddMessage(int sequenceNumber, MessageRole role, string content)
    {
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = ConversationId,
            SequenceNumber = sequenceNumber,
            Role = role,
            Content = content,
            CreatedAt = DateTime.UtcNow
        };

        Messages.Add(message);
        UpdatedAt = DateTime.UtcNow;

        _domainEvents.Add(new MessageAppendedEvent
        {
            ConversationId = ConversationId,
            UserId = UserId,
            MessageId = message.MessageId,
            SequenceNumber = sequenceNumber,
            Role = role
        });

        return message;
    }
    
    /// <summary>
    /// Records that a summary regeneration was requested at this time.
    /// Used for rate limiting duplicate regeneration requests.
    /// </summary>
    public void RecordRegenerationRequest()
    {
        LastRegenerationRequestedAtUtc = DateTime.UtcNow;
    }
}
