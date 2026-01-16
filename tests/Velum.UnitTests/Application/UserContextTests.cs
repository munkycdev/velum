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
        var expectedUserId = 42;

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
        userContext.SetUserId(42);

        // Assert
        userContext.IsResolved.ShouldBeTrue();
    }

    [Fact]
    public void SetUserId_CanBeCalledMultipleTimes()
    {
        // Arrange
        var userContext = new UserContext();

        // Act
        userContext.SetUserId(1);
        userContext.SetUserId(2);

        // Assert
        userContext.UserId.ShouldBe(2);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(-100)]
    public void SetUserId_WithInvalidValue_ThrowsArgumentException(int invalidUserId)
    {
        // Arrange
        var userContext = new UserContext();

        // Act & Assert
        Should.Throw<ArgumentException>(() => userContext.SetUserId(invalidUserId));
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
        userContext.SetUserId(42);

        // Assert
        userContext.IsAuthenticated.ShouldBeTrue();
    }
}
