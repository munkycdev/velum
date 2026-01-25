using Velum.Domain.Entities;

namespace Velum.Application.DTOs;

// ============================================
// Conversation DTOs
// ============================================

/// <summary>
/// Request to create a new conversation.
/// </summary>
public record CreateConversationRequest(string? Title);

/// <summary>
/// Request to update a conversation's title.
/// </summary>
public record UpdateConversationRequest(string? Title);

/// <summary>
/// Response representing a conversation without its messages.
/// </summary>
public record ConversationResponse(
    Guid ConversationId,
    string? Title,
    DateTime CreatedAt,
    DateTime UpdatedAt
)
{
    public static ConversationResponse FromEntity(Conversation conversation) => new(
        conversation.ConversationId,
        conversation.Title,
        conversation.CreatedAt,
        conversation.UpdatedAt
    );
}

/// <summary>
/// Response representing a conversation with its messages.
/// </summary>
public record ConversationWithMessagesResponse(
    Guid ConversationId,
    string? Title,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    IReadOnlyList<MessageResponse> Messages
);

// ============================================
// Message DTOs
// ============================================

/// <summary>
/// Request to add a user message to a conversation.
/// This triggers an AI response automatically.
/// </summary>
public record AddMessageRequest(string Content);

/// <summary>
/// Response representing a single message.
/// </summary>
public record MessageResponse(
    Guid MessageId,
    int SequenceNumber,
    string Role,
    string Content,
    DateTime CreatedAt
)
{
    public static MessageResponse FromEntity(Message message) => new(
        message.MessageId,
        message.SequenceNumber,
        message.Role.ToString(),
        message.Content,
        message.CreatedAt
    );
}

/// <summary>
/// Response from adding a message, includes both user and assistant messages.
/// </summary>
public record ConversationExchangeResponse(
    MessageResponse UserMessage,
    MessageResponse AssistantMessage,
    AIMetadataResponse AIMetadata
);

/// <summary>
/// Metadata about the AI response for transparency.
/// </summary>
public record AIMetadataResponse(
    string Model,
    int PromptTokens,
    int CompletionTokens
);

// ============================================
// User DTOs
// ============================================

/// <summary>
/// Response representing the current user.
/// </summary>
public record CurrentUserResponse(Guid UserId);

// ============================================
// Health DTOs
// ============================================

/// <summary>
/// Response for health check endpoint.
/// </summary>
public record HealthResponse(string Status);
