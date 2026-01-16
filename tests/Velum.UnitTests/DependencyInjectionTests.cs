using Shouldly;
using Velum.Application;

namespace Velum.UnitTests;

public class DependencyInjectionTests
{
    [Fact]
    public void AddApplication_ShouldReturnServiceCollection()
    {
        // Arrange
        var services = new Microsoft.Extensions.DependencyInjection.ServiceCollection();
        
        // Act
        var result = services.AddApplication();
        
        // Assert
        result.ShouldNotBeNull();
        result.ShouldBe(services);
    }
}
