using System.Text;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;

namespace Velum.Infrastructure.Services;

/// <summary>
/// Service for generating conversation summaries using the AI service.
/// Implements evidence-safe summarization per Velum's AI design principles.
/// </summary>
public class SummarizationService : ISummarizationService
{
    private readonly IAIService _aiService;

    public SummarizationService(IAIService aiService)
    {
        _aiService = aiService;
    }

    public async Task<SummarizationResult> GenerateSummaryAsync(
        SummarizationRequest request,
        CancellationToken cancellationToken = default)
    {
        if (request.Messages.Count == 0)
        {
            throw new InvalidOperationException("Cannot summarize a conversation with no messages.");
        }

        // Build the summarization prompt
        var prompt = BuildSummarizationPrompt(request.Messages);

        // Create a context with just the summarization prompt as a system message
        var systemMessage = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = request.ConversationId,
            SequenceNumber = 0,
            Role = MessageRole.System,
            Content = prompt,
            CreatedAt = DateTime.UtcNow
        };

        var context = new AIContext(new[] { systemMessage });

        // Generate the summary
        var response = await _aiService.GenerateResponseAsync(context, cancellationToken);

        // Extract message IDs for provenance (the IDs we sent, not model-inferred)
        var sourceMessageIds = request.Messages
            .Select(m => m.MessageId)
            .ToList();

        return new SummarizationResult(
            SummaryText: response.Content,
            ModelIdentifier: response.Model,
            SourceMessageIds: sourceMessageIds
        );
    }

    /// <summary>
    /// Builds the summarization prompt following Velum's AI design principles:
    /// - Describe what was discussed
    /// - Capture decisions or conclusions if explicitly stated
    /// - List open questions if present
    /// - Avoid interpretation, advice, or extrapolation
    /// - Say so if insufficient information exists
    /// </summary>
    private static string BuildSummarizationPrompt(IReadOnlyList<Message> messages)
    {
        var sb = new StringBuilder();

        sb.AppendLine("You are summarizing a conversation. Your task is to create a faithful, evidence-based summary.");
        sb.AppendLine();
        sb.AppendLine("Guidelines:");
        sb.AppendLine("- Describe what was discussed");
        sb.AppendLine("- Capture decisions or conclusions if explicitly stated");
        sb.AppendLine("- List open questions if present");
        sb.AppendLine("- Do NOT interpret, advise, or extrapolate");
        sb.AppendLine("- Do NOT add confidence where none exists");
        sb.AppendLine("- If insufficient information exists for a meaningful summary, say so");
        sb.AppendLine("- Use neutral, descriptive language");
        sb.AppendLine();
        sb.AppendLine("Conversation to summarize:");
        sb.AppendLine("---");

        foreach (var message in messages.OrderBy(m => m.SequenceNumber))
        {
            var role = message.Role switch
            {
                MessageRole.User => "User",
                MessageRole.Assistant => "Assistant",
                MessageRole.System => "System",
                _ => "Unknown"
            };

            sb.AppendLine($"[{role}]: {message.Content}");
            sb.AppendLine();
        }

        sb.AppendLine("---");
        sb.AppendLine();
        sb.AppendLine("Provide a summary of this conversation:");

        return sb.ToString();
    }
}
