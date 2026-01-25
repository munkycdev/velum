using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Velum.Application.Interfaces;
using Velum.Domain.Events;

namespace Velum.Infrastructure.Services;

/// <summary>
/// Domain event dispatcher that logs events for observability and invokes registered handlers.
/// Handlers are resolved from the service provider for each event type.
/// </summary>
public class DomainEventDispatcher : IDomainEventDispatcher
{
    private readonly IServiceProvider _serviceProvider;
    private readonly ILogger<DomainEventDispatcher> _logger;

    public DomainEventDispatcher(
        IServiceProvider serviceProvider,
        ILogger<DomainEventDispatcher> logger)
    {
        _serviceProvider = serviceProvider;
        _logger = logger;
    }

    public async Task DispatchAsync(IEnumerable<DomainEvent> events, CancellationToken cancellationToken = default)
    {
        foreach (var domainEvent in events)
        {
            // Log the event
            LogEvent(domainEvent);

            // Dispatch to registered handlers
            await DispatchToHandlersAsync(domainEvent, cancellationToken);
        }
    }

    private void LogEvent(DomainEvent domainEvent)
    {
        switch (domainEvent)
        {
            case ConversationCreatedEvent created:
                _logger.LogInformation(
                    "Domain Event: ConversationCreated - ConversationId={ConversationId}, UserId={UserId}, Title={Title}, OccurredAt={OccurredAt}",
                    created.ConversationId,
                    created.UserId,
                    created.Title ?? "(no title)",
                    created.OccurredAt);
                break;

            case MessageAppendedEvent appended:
                _logger.LogInformation(
                    "Domain Event: MessageAppended - ConversationId={ConversationId}, UserId={UserId}, MessageId={MessageId}, SequenceNumber={SequenceNumber}, Role={Role}, OccurredAt={OccurredAt}",
                    appended.ConversationId,
                    appended.UserId,
                    appended.MessageId,
                    appended.SequenceNumber,
                    appended.Role,
                    appended.OccurredAt);
                break;

            case SummaryInvalidatedEvent invalidated:
                _logger.LogInformation(
                    "Domain Event: SummaryInvalidated - SummaryId={SummaryId}, ConversationId={ConversationId}, UserId={UserId}, Reason={Reason}, OccurredAt={OccurredAt}",
                    invalidated.SummaryId,
                    invalidated.ConversationId,
                    invalidated.UserId,
                    invalidated.InvalidationReason,
                    invalidated.OccurredAt);
                break;

            default:
                _logger.LogInformation(
                    "Domain Event: {EventType} - OccurredAt={OccurredAt}",
                    domainEvent.GetType().Name,
                    domainEvent.OccurredAt);
                break;
        }
    }

    private async Task DispatchToHandlersAsync(DomainEvent domainEvent, CancellationToken cancellationToken)
    {
        var eventType = domainEvent.GetType();
        var handlerType = typeof(IDomainEventHandler<>).MakeGenericType(eventType);

        // Get all registered handlers for this event type
        var handlers = _serviceProvider.GetServices(handlerType);

        foreach (var handler in handlers)
        {
            if (handler == null) continue;

            try
            {
                // Invoke HandleAsync via reflection
                var method = handlerType.GetMethod("HandleAsync");
                if (method != null)
                {
                    var task = (Task?)method.Invoke(handler, new object[] { domainEvent, cancellationToken });
                    if (task != null)
                    {
                        await task;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex,
                    "Error in event handler {HandlerType} for event {EventType}",
                    handler.GetType().Name, eventType.Name);
                
                // Re-throw to fail the operation - handlers are part of the transaction
                throw;
            }
        }
    }
}
