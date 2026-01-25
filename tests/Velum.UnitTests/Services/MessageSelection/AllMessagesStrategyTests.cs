using NSubstitute;
using Shouldly;
using Velum.Application.Interfaces;
using Velum.Application.Services.MessageSelection;
using Velum.Domain.Entities;

namespace Velum.UnitTests.Services.MessageSelection;

public class AllMessagesStrategyTests
{
    private readonly IConversationRepository _mockRepository;
    private readonly AllMessagesStrategy _strategy;

    public AllMessagesStrategyTests()
    {
        _mockRepository = Substitute.For<IConversationRepository>();
        _strategy = new AllMessagesStrategy(_mockRepository);
    }

    [Fact]
    public void StrategyName_ReturnsAllMessages()
    {
        // Assert
        _strategy.StrategyName.ShouldBe("AllMessages");
    }

    [Fact]
    public async Task SelectMessagesAsync_RetrievesAllMessagesFromRepository()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var messages = new List<Message>
        {
            CreateMessage(conversationId, 1, MessageRole.User, "First message"),
            CreateMessage(conversationId, 2, MessageRole.Assistant, "Second message"),
            CreateMessage(conversationId, 3, MessageRole.User, "Third message")
        };

        _mockRepository
            .GetMessagesAsync(userId, conversationId, 0, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(messages);

        // Act
        var result = await _strategy.SelectMessagesAsync(conversationId, userId);

        // Assert
        result.SelectedMessages.ShouldBe(messages);
        result.StrategyName.ShouldBe("AllMessages");
        
        await _mockRepository.Received(1).GetMessagesAsync(
            userId, 
            conversationId, 
            0, 
            int.MaxValue, 
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task SelectMessagesAsync_ReturnsSelectedMessageIds()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var message1 = CreateMessage(conversationId, 1, MessageRole.User, "First");
        var message2 = CreateMessage(conversationId, 2, MessageRole.Assistant, "Second");
        var messages = new List<Message> { message1, message2 };

        _mockRepository
            .GetMessagesAsync(userId, conversationId, 0, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(messages);

        // Act
        var result = await _strategy.SelectMessagesAsync(conversationId, userId);

        // Assert
        result.SelectedMessageIds.ShouldBe(new[] { message1.MessageId, message2.MessageId });
    }

    [Fact]
    public async Task SelectMessagesAsync_IncludesMetadataWithTotalCount()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var messages = new List<Message>
        {
            CreateMessage(conversationId, 1, MessageRole.User, "First"),
            CreateMessage(conversationId, 2, MessageRole.Assistant, "Second"),
            CreateMessage(conversationId, 3, MessageRole.User, "Third"),
            CreateMessage(conversationId, 4, MessageRole.Assistant, "Fourth")
        };

        _mockRepository
            .GetMessagesAsync(userId, conversationId, 0, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(messages);

        // Act
        var result = await _strategy.SelectMessagesAsync(conversationId, userId);

        // Assert
        result.Metadata.ShouldNotBeNull();
        result.Metadata.ShouldContainKey("TotalMessages");
        result.Metadata["TotalMessages"].ShouldBe(4);
    }

    [Fact]
    public async Task SelectMessagesAsync_WithEmptyConversation_ReturnsEmptyResult()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var messages = new List<Message>();

        _mockRepository
            .GetMessagesAsync(userId, conversationId, 0, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(messages);

        // Act
        var result = await _strategy.SelectMessagesAsync(conversationId, userId);

        // Assert
        result.SelectedMessages.ShouldBeEmpty();
        result.SelectedMessageIds.ShouldBeEmpty();
        result.Metadata!["TotalMessages"].ShouldBe(0);
    }

    private static Message CreateMessage(Guid conversationId, int sequenceNumber, MessageRole role, string content)
    {
        var message = new Message
        {
            MessageId = Guid.NewGuid(),
            ConversationId = conversationId,
            SequenceNumber = sequenceNumber,
            Role = role,
            Content = content,
            CreatedAt = DateTime.UtcNow
        };
        message.MarkAsInitialized();
        return message;
    }
}
