using Microsoft.EntityFrameworkCore;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;

namespace Velum.Infrastructure.Services;

public class UserService : IUserService
{
    private readonly VelumDbContext _context;

    public UserService(VelumDbContext context)
    {
        _context = context;
    }

    public async Task<Guid> GetOrCreateUserAsync(string externalSubject, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(externalSubject))
        {
            throw new ArgumentException("External subject cannot be null or empty.", nameof(externalSubject));
        }

        // Try to find existing user
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.ExternalSubject == externalSubject, cancellationToken);

        if (user != null)
        {
            return user.UserId;
        }

        // Create new user
        user = new User
        {
            UserId = Guid.NewGuid(),
            ExternalSubject = externalSubject,
            CreatedAt = DateTime.UtcNow
        };

        _context.Users.Add(user);
        await _context.SaveChangesAsync(cancellationToken);

        return user.UserId;
    }
}
