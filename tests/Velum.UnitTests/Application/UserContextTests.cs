using Shouldly;
using Velum.Application.Services;

namespace Velum.UnitTests.Application;

public class UserContextTests
{
    [Fact]
    public void UserId_WhenNotSet_ThrowsInvalidOperationException()
    {
        // Arrange
        var userContext = new UserContext();

        // Act & Assert
        Should.Throw<InvalidOperationException>(() => userContext.UserId);
    }

    [Fact]
    public void UserId_WhenSet_ReturnsCorrectValue()
    {
        // Arrange
        var userContext = new UserContext();
        var expectedUserId = Guid.NewGuid();

        // Act
        userContext.SetUserId(expectedUserId);

        // Assert
        userContext.UserId.ShouldBe(expectedUserId);
    }

    [Fact]
    public void IsResolved_WhenNotSet_ReturnsFalse()
    {
        // Arrange
        var userContext = new UserContext();

        // Act & Assert
        userContext.IsResolved.ShouldBeFalse();
    }

    [Fact]
    public void IsResolved_WhenSet_ReturnsTrue()
    {
        // Arrange
        var userContext = new UserContext();

        // Act
        userContext.SetUserId(Guid.NewGuid());

        // Assert
        userContext.IsResolved.ShouldBeTrue();
    }

    [Fact]
    public void SetUserId_CanBeCalledMultipleTimes()
    {
        // Arrange
        var userContext = new UserContext();
        var firstId = Guid.NewGuid();
        var secondId = Guid.NewGuid();

        // Act
        userContext.SetUserId(firstId);
        userContext.SetUserId(secondId);

        // Assert
        userContext.UserId.ShouldBe(secondId);
    }

    [Fact]
    public void SetUserId_WithEmptyGuid_ThrowsArgumentException()
    {
        // Arrange
        var userContext = new UserContext();

        // Act & Assert
        Should.Throw<ArgumentException>(() => userContext.SetUserId(Guid.Empty));
    }

    [Fact]
    public void IsAuthenticated_WhenNotSet_ReturnsFalse()
    {
        // Arrange
        var userContext = new UserContext();

        // Act & Assert
        userContext.IsAuthenticated.ShouldBeFalse();
    }

    [Fact]
    public void IsAuthenticated_WhenSetWithValidUserId_ReturnsTrue()
    {
        // Arrange
        var userContext = new UserContext();

        // Act
        userContext.SetUserId(Guid.NewGuid());

        // Assert
        userContext.IsAuthenticated.ShouldBeTrue();
    }
}
