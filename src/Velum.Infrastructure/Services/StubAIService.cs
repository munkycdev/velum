using Velum.Application.Interfaces;

namespace Velum.Infrastructure.Services;

/// <summary>
/// Stub AI service for development and testing.
/// Returns predictable responses without calling an actual AI provider.
/// </summary>
public class StubAIService : IAIService
{
    public Task<AIResponse> GenerateResponseAsync(AIContext context, CancellationToken cancellationToken = default)
    {
        // Generate a simple response based on the last message
        var lastMessage = context.RecentMessages.LastOrDefault();
        var responseContent = lastMessage != null
            ? $"I received your message: \"{Truncate(lastMessage.Content, 50)}\". This is a stub response."
            : "Hello! This is a stub AI response.";

        var response = new AIResponse(
            Content: responseContent,
            Model: "stub-model-v1",
            PromptTokens: EstimateTokens(context),
            CompletionTokens: EstimateTokens(responseContent)
        );

        return Task.FromResult(response);
    }

    private static string Truncate(string text, int maxLength)
    {
        if (string.IsNullOrEmpty(text) || text.Length <= maxLength)
            return text;
        return text[..maxLength] + "...";
    }

    private static int EstimateTokens(AIContext context)
    {
        var totalChars = context.RecentMessages.Sum(m => m.Content.Length);
        if (context.Summary != null)
            totalChars += context.Summary.Content.Length;
        // Rough estimate: 4 chars per token
        return totalChars / 4;
    }

    private static int EstimateTokens(string text)
    {
        return text.Length / 4;
    }
}
