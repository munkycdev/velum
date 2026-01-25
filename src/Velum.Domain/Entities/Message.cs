namespace Velum.Domain.Entities;

public enum MessageRole
{
    User,
    Assistant,
    System
}

/// <summary>
/// Represents an immutable message within a conversation.
/// Once created, message content and metadata cannot be modified.
/// </summary>
public class Message
{
    private Guid _messageId;
    private Guid _conversationId;
    private int _sequenceNumber;
    private MessageRole _role;
    private string _content = string.Empty;
    private DateTime _createdAt;
    private bool _isInitialized;

    public Guid MessageId
    {
        get => _messageId;
        set
        {
            ThrowIfAlreadyInitialized(nameof(MessageId));
            _messageId = value;
        }
    }

    public Guid ConversationId
    {
        get => _conversationId;
        set
        {
            ThrowIfAlreadyInitialized(nameof(ConversationId));
            _conversationId = value;
        }
    }

    public int SequenceNumber
    {
        get => _sequenceNumber;
        set
        {
            ThrowIfAlreadyInitialized(nameof(SequenceNumber));
            _sequenceNumber = value;
        }
    }

    public MessageRole Role
    {
        get => _role;
        set
        {
            ThrowIfAlreadyInitialized(nameof(Role));
            _role = value;
        }
    }

    public required string Content
    {
        get => _content;
        set
        {
            ThrowIfAlreadyInitialized(nameof(Content));
            _content = value;
        }
    }

    public DateTime CreatedAt
    {
        get => _createdAt;
        set
        {
            ThrowIfAlreadyInitialized(nameof(CreatedAt));
            _createdAt = value;
        }
    }

    // Navigation property - not part of immutability contract
    public Conversation? Conversation { get; set; }

    /// <summary>
    /// Marks the message as initialized, preventing further property modifications.
    /// Called automatically after EF Core materialization or can be called manually.
    /// </summary>
    public void MarkAsInitialized()
    {
        _isInitialized = true;
    }

    /// <summary>
    /// Indicates whether the message has been marked as initialized (immutable).
    /// </summary>
    public bool IsInitialized => _isInitialized;

    private void ThrowIfAlreadyInitialized(string propertyName)
    {
        if (_isInitialized)
        {
            throw new InvalidOperationException(
                $"Cannot modify {propertyName} on an initialized Message. Messages are immutable once persisted.");
        }
    }
}
