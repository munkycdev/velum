using Velum.Domain.Events;

namespace Velum.Application.Interfaces;

/// <summary>
/// Handler for a specific type of domain event.
/// Implementations are invoked after the aggregate is successfully persisted.
/// </summary>
/// <typeparam name="TEvent">The type of domain event to handle.</typeparam>
public interface IDomainEventHandler<in TEvent> where TEvent : DomainEvent
{
    /// <summary>
    /// Handles the domain event.
    /// </summary>
    Task HandleAsync(TEvent domainEvent, CancellationToken cancellationToken = default);
}
