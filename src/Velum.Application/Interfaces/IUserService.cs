namespace Velum.Application.Interfaces;

public interface IUserService
{
    Task<int> GetOrCreateUserAsync(string externalSubject, CancellationToken cancellationToken = default);
}
