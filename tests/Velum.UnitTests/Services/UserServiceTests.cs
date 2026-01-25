using Microsoft.EntityFrameworkCore;
using Shouldly;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;
using Velum.Infrastructure.Services;

namespace Velum.UnitTests.Services;

public class UserServiceTests : IDisposable
{
    private readonly VelumDbContext _context;
    private readonly UserService _userService;

    public UserServiceTests()
    {
        var options = new DbContextOptionsBuilder<VelumDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        _context = new VelumDbContext(options);
        _userService = new UserService(_context);
    }

    [Fact]
    public async Task GetOrCreateUserAsync_CreatesNewUser_WhenNotExists()
    {
        // Arrange
        const string externalSubject = "auth0|12345";

        // Act
        var userId = await _userService.GetOrCreateUserAsync(externalSubject);

        // Assert
        userId.ShouldNotBe(Guid.Empty);
        var user = await _context.Users.FindAsync(userId);
        user.ShouldNotBeNull();
        user.ExternalSubject.ShouldBe(externalSubject);
        user.CreatedAt.ShouldBeInRange(DateTime.UtcNow.AddSeconds(-5), DateTime.UtcNow);
    }

    [Fact]
    public async Task GetOrCreateUserAsync_ReturnsExistingUser_WhenExists()
    {
        // Arrange
        const string externalSubject = "auth0|67890";
        var existingUser = new User
        {
            UserId = Guid.NewGuid(),
            ExternalSubject = externalSubject,
            CreatedAt = DateTime.UtcNow.AddDays(-1)
        };
        _context.Users.Add(existingUser);
        await _context.SaveChangesAsync();
        var existingUserId = existingUser.UserId;

        // Act
        var userId = await _userService.GetOrCreateUserAsync(externalSubject);

        // Assert
        userId.ShouldBe(existingUserId);
        var userCount = await _context.Users.CountAsync(u => u.ExternalSubject == externalSubject);
        userCount.ShouldBe(1); // Should not create duplicate
    }

    [Fact]
    public async Task GetOrCreateUserAsync_SequentialRequests_ReturnSameUserId()
    {
        // Arrange
        const string externalSubject = "auth0|sequential";

        // Note: True concurrency testing requires a real database with unique constraints.
        // In-memory database doesn't properly enforce unique constraints during concurrent operations.
        // This test verifies sequential idempotency instead.

        // Act - Make sequential calls
        var userId1 = await _userService.GetOrCreateUserAsync(externalSubject);
        var userId2 = await _userService.GetOrCreateUserAsync(externalSubject);
        var userId3 = await _userService.GetOrCreateUserAsync(externalSubject);

        // Assert - All should return the same userId
        userId1.ShouldBe(userId2);
        userId2.ShouldBe(userId3);
        var userCount = await _context.Users.CountAsync(u => u.ExternalSubject == externalSubject);
        userCount.ShouldBe(1); // Should only create one user
    }

    public void Dispose()
    {
        _context.Dispose();
        GC.SuppressFinalize(this);
    }
}
