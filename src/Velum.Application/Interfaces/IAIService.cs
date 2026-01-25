using Velum.Domain.Entities;

namespace Velum.Application.Interfaces;

/// <summary>
/// Represents the context provided to the AI for generating a response.
/// </summary>
public record AIContext(
    IReadOnlyList<Message> RecentMessages,
    ConversationSummary? Summary = null,
    string? UserProfileContext = null
);

/// <summary>
/// Represents an AI-generated response (not yet persisted).
/// </summary>
public record AIResponse(
    string Content,
    string Model,
    int PromptTokens,
    int CompletionTokens
);

/// <summary>
/// Interface for AI service interactions. Stateless - does not persist responses.
/// </summary>
public interface IAIService
{
    /// <summary>
    /// Generates a response based on the provided context.
    /// Does not persist the response - that's the caller's responsibility.
    /// </summary>
    Task<AIResponse> GenerateResponseAsync(AIContext context, CancellationToken cancellationToken = default);
}
