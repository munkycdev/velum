namespace Velum.Application.Interfaces;

public interface IUserService
{
    Task<Guid> GetOrCreateUserAsync(string externalSubject, CancellationToken cancellationToken = default);
}
