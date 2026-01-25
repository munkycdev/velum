namespace Velum.Domain.Events;

/// <summary>
/// Base class for all domain events.
/// Domain events represent something meaningful that happened in the domain.
/// They are raised by aggregates and dispatched after persistence succeeds.
/// </summary>
public abstract class DomainEvent
{
    /// <summary>
    /// When this event occurred (UTC).
    /// </summary>
    public DateTime OccurredAt { get; } = DateTime.UtcNow;
}
