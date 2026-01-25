using Velum.Application.Interfaces;
using Velum.Domain.Entities;

namespace Velum.Application.Services.MessageSelection;

/// <summary>
/// Default message selection strategy: selects all messages in a conversation.
/// 
/// This is the Stage 1 implementation - straightforward and predictable.
/// Future strategies might implement:
/// - Sliding windows (last N messages)
/// - Recency-weighted selection
/// - Topic-based filtering
/// - Token-aware truncation
/// 
/// This strategy is stateless and safe to register as a singleton.
/// </summary>
public class AllMessagesStrategy : IMessageSelectionStrategy
{
    private readonly IConversationRepository _conversationRepository;

    public AllMessagesStrategy(IConversationRepository conversationRepository)
    {
        _conversationRepository = conversationRepository;
    }

    /// <inheritdoc />
    public string StrategyName => "AllMessages";

    /// <inheritdoc />
    public async Task<MessageSelectionResult> SelectMessagesAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        // Retrieve all messages for the conversation, ordered by sequence number
        var messages = await _conversationRepository.GetMessagesAsync(
            userId,
            conversationId,
            skip: 0,
            take: int.MaxValue, // Get all messages
            cancellationToken);

        return new MessageSelectionResult(
            SelectedMessages: messages,
            StrategyName: StrategyName,
            Metadata: new Dictionary<string, object>
            {
                { "TotalMessages", messages.Count }
            }
        );
    }
}
