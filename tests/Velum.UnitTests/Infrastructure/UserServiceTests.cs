using Microsoft.EntityFrameworkCore;
using Shouldly;
using Velum.Infrastructure.Persistence;
using Velum.Infrastructure.Services;

namespace Velum.UnitTests.Infrastructure;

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
    public async Task GetOrCreateUserAsync_WithNewSubject_CreatesNewUser()
    {
        // Arrange
        var externalSubject = "auth0|123456";

        // Act
        var userId = await _userService.GetOrCreateUserAsync(externalSubject);

        // Assert
        userId.ShouldNotBe(Guid.Empty);
        
        var user = await _context.Users.FirstOrDefaultAsync(u => u.ExternalSubject == externalSubject);
        user.ShouldNotBeNull();
        user.UserId.ShouldBe(userId);
        user.ExternalSubject.ShouldBe(externalSubject);
        user.CreatedAt.ShouldBeInRange(DateTime.UtcNow.AddSeconds(-5), DateTime.UtcNow);
    }

    [Fact]
    public async Task GetOrCreateUserAsync_WithExistingSubject_ReturnsExistingUserId()
    {
        // Arrange
        var externalSubject = "auth0|654321";
        var firstUserId = await _userService.GetOrCreateUserAsync(externalSubject);

        // Act
        var secondUserId = await _userService.GetOrCreateUserAsync(externalSubject);

        // Assert
        secondUserId.ShouldBe(firstUserId);
        
        var userCount = await _context.Users.CountAsync(u => u.ExternalSubject == externalSubject);
        userCount.ShouldBe(1);
    }

    [Fact]
    public async Task GetOrCreateUserAsync_WithMultipleUsers_CreatesDistinctUsers()
    {
        // Arrange
        var subject1 = "auth0|user1";
        var subject2 = "google-oauth2|user2";

        // Act
        var userId1 = await _userService.GetOrCreateUserAsync(subject1);
        var userId2 = await _userService.GetOrCreateUserAsync(subject2);

        // Assert
        userId1.ShouldNotBe(userId2);
        
        var totalUsers = await _context.Users.CountAsync();
        totalUsers.ShouldBe(2);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task GetOrCreateUserAsync_WithInvalidSubject_ThrowsArgumentException(string? invalidSubject)
    {
        // Act & Assert
        await Should.ThrowAsync<ArgumentException>(async () =>
            await _userService.GetOrCreateUserAsync(invalidSubject!));
    }

    [Fact]
    public async Task GetOrCreateUserAsync_SequentialCalls_ReturnsSameUserId()
    {
        // Arrange
        var externalSubject = "auth0|sequential";
        
        // Note: True concurrency testing requires a real database with unique constraints.
        // In-memory database doesn't properly enforce unique constraints during concurrent operations.
        // This test verifies sequential idempotency instead.

        // Act - Make sequential calls
        var userId1 = await _userService.GetOrCreateUserAsync(externalSubject);
        var userId2 = await _userService.GetOrCreateUserAsync(externalSubject);
        var userId3 = await _userService.GetOrCreateUserAsync(externalSubject);

        // Assert
        userId1.ShouldBe(userId2);
        userId2.ShouldBe(userId3);
        
        var userCount = await _context.Users.CountAsync(u => u.ExternalSubject == externalSubject);
        userCount.ShouldBe(1);
    }

    public void Dispose()
    {
        _context.Dispose();
        GC.SuppressFinalize(this);
    }
}
