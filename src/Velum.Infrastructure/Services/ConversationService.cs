using Velum.Application.Interfaces;
using Velum.Application.Services;
using Velum.Domain.Entities;

namespace Velum.Infrastructure.Services;

public class ConversationService : IConversationService
{
    private readonly IConversationRepository _conversationRepository;
    private readonly ISummaryRepository _summaryRepository;
    private readonly IAIService _aiService;
    private readonly UserContext _userContext;
    private readonly ConversationServiceOptions _options;

    public ConversationService(
        IConversationRepository conversationRepository,
        ISummaryRepository summaryRepository,
        IAIService aiService,
        UserContext userContext,
        ConversationServiceOptions? options = null)
    {
        _conversationRepository = conversationRepository;
        _summaryRepository = summaryRepository;
        _aiService = aiService;
        _userContext = userContext;
        _options = options ?? new ConversationServiceOptions();
    }

    public async Task<Conversation> CreateConversationAsync(string? title, CancellationToken cancellationToken = default)
    {
        return await _conversationRepository.CreateAsync(_userContext.UserId, title, cancellationToken);
    }

    public async Task<Conversation?> GetConversationAsync(Guid conversationId, CancellationToken cancellationToken = default)
    {
        return await _conversationRepository.GetByIdAsync(conversationId, _userContext.UserId, cancellationToken);
    }

    public async Task<IReadOnlyList<Conversation>> GetRecentConversationsAsync(int limit = 20, CancellationToken cancellationToken = default)
    {
        return await _conversationRepository.GetRecentAsync(_userContext.UserId, limit, cancellationToken);
    }

    public async Task<ConversationExchangeResult> AddUserMessageAndGetAIResponseAsync(
        Guid conversationId,
        string userMessage,
        CancellationToken cancellationToken = default)
    {
        // 1. Persist the user message
        var userMsg = await _conversationRepository.AddMessageAsync(
            conversationId,
            _userContext.UserId,
            MessageRole.User,
            userMessage,
            cancellationToken);

        // 2. Assemble AI context
        var recentMessages = await _conversationRepository.GetRecentMessagesAsync(
            conversationId,
            _userContext.UserId,
            _options.ContextWindowMessageCount,
            cancellationToken);

        var summary = await _summaryRepository.GetCurrentSummaryAsync(
            conversationId,
            _userContext.UserId,
            cancellationToken);

        var aiContext = new AIContext(recentMessages, summary);

        // 3. Call AI service
        var aiResponse = await _aiService.GenerateResponseAsync(aiContext, cancellationToken);

        // 4. Persist the assistant response
        var assistantMsg = await _conversationRepository.AddMessageAsync(
            conversationId,
            _userContext.UserId,
            MessageRole.Assistant,
            aiResponse.Content,
            cancellationToken);

        return new ConversationExchangeResult(userMsg, assistantMsg, aiResponse);
    }

    public async Task<IReadOnlyList<Message>> GetMessagesAsync(Guid conversationId, int? skip = null, int? take = null, CancellationToken cancellationToken = default)
    {
        return await _conversationRepository.GetMessagesAsync(conversationId, _userContext.UserId, skip, take, cancellationToken);
    }

    public async Task UpdateTitleAsync(Guid conversationId, string? newTitle, CancellationToken cancellationToken = default)
    {
        await _conversationRepository.UpdateTitleAsync(conversationId, _userContext.UserId, newTitle, cancellationToken);
    }

    public async Task DeleteConversationAsync(Guid conversationId, CancellationToken cancellationToken = default)
    {
        await _conversationRepository.DeleteAsync(conversationId, _userContext.UserId, cancellationToken);
    }
}

/// <summary>
/// Configuration options for the conversation service.
/// </summary>
public class ConversationServiceOptions
{
    /// <summary>
    /// Number of recent messages to include in AI context window.
    /// </summary>
    public int ContextWindowMessageCount { get; set; } = 20;
}
