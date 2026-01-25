using NSubstitute;
using Shouldly;
using Velum.Application.Interfaces;
using Velum.Application.Services;
using Velum.Domain.Entities;
using Velum.Infrastructure.Services;

namespace Velum.UnitTests.Services;

public class ConversationServiceTests
{
    private readonly IConversationRepository _conversationRepository;
    private readonly ISummaryRepository _summaryRepository;
    private readonly IAIService _aiService;
    private readonly UserContext _userContext;
    private readonly ConversationService _service;
    private readonly Guid _testUserId = Guid.NewGuid();

    public ConversationServiceTests()
    {
        _conversationRepository = Substitute.For<IConversationRepository>();
        _summaryRepository = Substitute.For<ISummaryRepository>();
        _aiService = Substitute.For<IAIService>();
        _userContext = new UserContext();
        _userContext.SetUserId(_testUserId);

        _service = new ConversationService(
            _conversationRepository, 
            _summaryRepository, 
            _aiService, 
            _userContext);
    }

    [Fact]
    public async Task CreateConversationAsync_CallsRepository_WithCurrentUserId()
    {
        // Arrange
        var title = "Test Conversation";
        var expectedConversation = new Conversation
        {
            ConversationId = Guid.NewGuid(),
            UserId = _testUserId,
            Title = title,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _conversationRepository.CreateAsync(_testUserId, title, Arg.Any<CancellationToken>())
            .Returns(expectedConversation);

        // Act
        var result = await _service.CreateConversationAsync(title);

        // Assert
        result.ShouldBe(expectedConversation);
        await _conversationRepository.Received(1).CreateAsync(_testUserId, title, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task GetConversationAsync_CallsRepository_WithCurrentUserId()
    {
        // Arrange
        var conversationId = Guid.NewGuid();

        // Act
        await _service.GetConversationAsync(conversationId);

        // Assert
        await _conversationRepository.Received(1).GetByIdAsync(conversationId, _testUserId, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task AddUserMessageAndGetAIResponseAsync_CompletesFullFlow()
    {
        // Arrange
        var conversationId = Guid.NewGuid();
        var userMessageContent = "Hello AI!";

        var userMessage = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = conversationId,
            SequenceNumber = 1,
            Role = MessageRole.User,
            Content = userMessageContent,
            CreatedAt = DateTime.UtcNow
        };

        var assistantMessage = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = conversationId,
            SequenceNumber = 2,
            Role = MessageRole.Assistant,
            Content = "Hello! How can I help?",
            CreatedAt = DateTime.UtcNow
        };

        var aiResponse = new AIResponse(
            Content: "Hello! How can I help?",
            Model: "test-model",
            PromptTokens: 10,
            CompletionTokens: 5
        );

        _conversationRepository.AddMessageAsync(conversationId, _testUserId, MessageRole.User, userMessageContent, Arg.Any<CancellationToken>())
            .Returns(userMessage);

        _conversationRepository.GetRecentMessagesAsync(conversationId, _testUserId, Arg.Any<int>(), Arg.Any<CancellationToken>())
            .Returns(new List<Message> { userMessage });

        _summaryRepository.GetCurrentSummaryAsync(conversationId, _testUserId, Arg.Any<CancellationToken>())
            .Returns((ConversationSummary?)null);

        _aiService.GenerateResponseAsync(Arg.Any<AIContext>(), Arg.Any<CancellationToken>())
            .Returns(aiResponse);

        _conversationRepository.AddMessageAsync(conversationId, _testUserId, MessageRole.Assistant, aiResponse.Content, Arg.Any<CancellationToken>())
            .Returns(assistantMessage);

        // Act
        var result = await _service.AddUserMessageAndGetAIResponseAsync(conversationId, userMessageContent);

        // Assert
        result.UserMessage.ShouldBe(userMessage);
        result.AssistantMessage.ShouldBe(assistantMessage);
        result.AIMetadata.ShouldBe(aiResponse);

        // Verify the flow
        Received.InOrder(() =>
        {
            _conversationRepository.AddMessageAsync(conversationId, _testUserId, MessageRole.User, userMessageContent, Arg.Any<CancellationToken>());
            _conversationRepository.GetRecentMessagesAsync(conversationId, _testUserId, Arg.Any<int>(), Arg.Any<CancellationToken>());
            _summaryRepository.GetCurrentSummaryAsync(conversationId, _testUserId, Arg.Any<CancellationToken>());
            _aiService.GenerateResponseAsync(Arg.Any<AIContext>(), Arg.Any<CancellationToken>());
            _conversationRepository.AddMessageAsync(conversationId, _testUserId, MessageRole.Assistant, aiResponse.Content, Arg.Any<CancellationToken>());
        });
    }

    [Fact]
    public async Task AddUserMessageAndGetAIResponseAsync_IncludesSummaryInContext_WhenAvailable()
    {
        // Arrange
        var conversationId = Guid.NewGuid();
        var summary = ConversationSummary.Create(
            conversationId,
            "Previous discussion summary",
            "gpt-4",
            1,
            new[] { Guid.NewGuid() });

        _conversationRepository.AddMessageAsync(Arg.Any<Guid>(), Arg.Any<Guid>(), Arg.Any<MessageRole>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(new Message { MessageId = Guid.NewGuid(), ConversationId = conversationId, SequenceNumber = 1, Role = MessageRole.User, Content = "test", CreatedAt = DateTime.UtcNow });

        _conversationRepository.GetRecentMessagesAsync(Arg.Any<Guid>(), Arg.Any<Guid>(), Arg.Any<int>(), Arg.Any<CancellationToken>())
            .Returns(new List<Message>());

        _summaryRepository.GetCurrentSummaryAsync(conversationId, _testUserId, Arg.Any<CancellationToken>())
            .Returns(summary);

        _aiService.GenerateResponseAsync(Arg.Any<AIContext>(), Arg.Any<CancellationToken>())
            .Returns(new AIResponse("Response", "model", 10, 5));

        // Act
        await _service.AddUserMessageAndGetAIResponseAsync(conversationId, "Hello");

        // Assert - verify AI was called with context containing the summary
        await _aiService.Received(1).GenerateResponseAsync(
            Arg.Is<AIContext>(ctx => ctx.Summary == summary),
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task DeleteConversationAsync_CallsRepository_WithCurrentUserId()
    {
        // Arrange
        var conversationId = Guid.NewGuid();

        // Act
        await _service.DeleteConversationAsync(conversationId);

        // Assert
        await _conversationRepository.Received(1).DeleteAsync(conversationId, _testUserId, Arg.Any<CancellationToken>());
    }
}
