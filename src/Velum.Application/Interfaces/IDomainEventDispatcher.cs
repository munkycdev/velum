using Velum.Domain.Events;

namespace Velum.Application.Interfaces;

/// <summary>
/// Dispatches domain events after aggregate persistence.
/// Implementations may log, queue, or invoke handlers.
/// </summary>
public interface IDomainEventDispatcher
{
    /// <summary>
    /// Dispatches a collection of domain events.
    /// Called after the aggregate has been successfully persisted.
    /// </summary>
    Task DispatchAsync(IEnumerable<DomainEvent> events, CancellationToken cancellationToken = default);
}
