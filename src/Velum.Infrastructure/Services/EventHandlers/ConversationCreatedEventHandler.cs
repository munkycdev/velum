using Microsoft.Extensions.Logging;
using Velum.Application.Interfaces;
using Velum.Domain.Events;

namespace Velum.Infrastructure.Services.EventHandlers;

/// <summary>
/// Handles ConversationCreatedEvent.
/// Currently just logs the event. We don't enqueue summarization for empty conversations.
/// </summary>
public class ConversationCreatedEventHandler : IDomainEventHandler<ConversationCreatedEvent>
{
    private readonly ILogger<ConversationCreatedEventHandler> _logger;

    public ConversationCreatedEventHandler(ILogger<ConversationCreatedEventHandler> logger)
    {
        _logger = logger;
    }

    public Task HandleAsync(ConversationCreatedEvent domainEvent, CancellationToken cancellationToken = default)
    {
        _logger.LogInformation(
            "Conversation {ConversationId} created for user {UserId} with title '{Title}'",
            domainEvent.ConversationId, domainEvent.UserId, domainEvent.Title ?? "(no title)");

        // No summarization needed for a new conversation with no messages
        return Task.CompletedTask;
    }
}
