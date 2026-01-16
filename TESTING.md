# Velum Testing Infrastructure

## Test Projects

### 1. Velum.UnitTests
Location: `tests/Velum.UnitTests`

**Purpose**: Fast, isolated tests for business logic in Domain and Application layers.

**Stack**:
- xUnit
- Shouldly (fluent assertions)
- Microsoft.NET.Test.Sdk
- coverlet.collector (code coverage)

**References**:
- Velum.Domain
- Velum.Application

**Run Command**:
```bash
dotnet test tests/Velum.UnitTests/Velum.UnitTests.csproj
```

### 2. Velum.IntegrationTests
Location: `tests/Velum.IntegrationTests`

**Purpose**: End-to-end tests that verify the entire application stack, including Web API endpoints.

**Stack**:
- xUnit
- Shouldly (fluent assertions)
- Microsoft.AspNetCore.Mvc.Testing (WebApplicationFactory)
- Microsoft.NET.Test.Sdk
- coverlet.collector (code coverage)

**References**:
- Velum.Web

**Run Command**:
```bash
dotnet test tests/Velum.IntegrationTests/Velum.IntegrationTests.csproj
```

## Running Tests

### Run All Tests
```bash
cd Z:\repos\velum
dotnet test
```

### Run Only Unit Tests
```bash
cd Z:\repos\velum
dotnet test tests/Velum.UnitTests/Velum.UnitTests.csproj
```

### Run Only Integration Tests
```bash
cd Z:\repos\velum
dotnet test tests/Velum.IntegrationTests/Velum.IntegrationTests.csproj
```

### Run Tests with Code Coverage
```bash
dotnet test --collect:"XPlat Code Coverage"
```

### Run Tests in Watch Mode (for development)
```bash
# Unit tests
dotnet watch test --project tests/Velum.UnitTests/Velum.UnitTests.csproj

# Integration tests
dotnet watch test --project tests/Velum.IntegrationTests/Velum.IntegrationTests.csproj
```

## Database Strategy for Integration Tests

### Current Approach: In-Memory (Stage 1.0.1)
For Stage 1.0.1, we are **NOT** using a database yet as no database infrastructure has been added to the application. When database functionality is added in future stages, the integration tests will need a database strategy.

### Recommended Future Approach: Testcontainers + SQL Server

**When database functionality is added**, the recommended approach is:

1. **Use Testcontainers** with SQL Server for integration tests
2. **Why Testcontainers?**
   - Tests run against real SQL Server (production-like environment)
   - Automatic container lifecycle management
   - Isolated test environments
   - No shared state between test runs
   - Works in CI/CD pipelines

**Implementation Plan** (for future stage):
```csharp
// TODO: Add when database is implemented
// Install: Testcontainers.MsSql
public class IntegrationTestWebApplicationFactory : WebApplicationFactory<Program>
{
    private readonly MsSqlContainer _dbContainer = new MsSqlBuilder()
        .WithImage("mcr.microsoft.com/mssql/server:2022-latest")
        .Build();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.ConfigureServices(services =>
        {
            // Remove production DbContext
            var descriptor = services.SingleOrDefault(
                d => d.ServiceType == typeof(DbContextOptions<VelumDbContext>));
            if (descriptor != null) services.Remove(descriptor);

            // Add test DbContext pointing to container
            services.AddDbContext<VelumDbContext>(options =>
                options.UseSqlServer(_dbContainer.GetConnectionString()));
        });
    }

    public override async Task InitializeAsync()
    {
        await _dbContainer.StartAsync();
        await base.InitializeAsync();
    }

    public override async Task DisposeAsync()
    {
        await base.DisposeAsync();
        await _dbContainer.DisposeAsync();
    }
}
```

### Alternative: SQLite In-Memory (Temporary Fallback)
If Testcontainers proves too heavy or slow during early development:

**Tradeoffs**:
- ✅ Fast test execution
- ✅ No Docker dependency
- ❌ Different database engine than production (SQL Server)
- ❌ May hide SQL Server-specific bugs
- ❌ Limited feature support (sequences, certain data types)

**Recommendation**: Only use SQLite in-memory as a temporary measure. Migrate to Testcontainers + SQL Server before production.

## Test Guidelines (for Future Stages)

### When to Write Unit Tests
- Pure business logic in Domain layer
- Application services and use cases
- Validation logic
- Domain model behavior

### When to Write Integration Tests
- API endpoints
- Full request/response cycles
- Database operations (when added)
- Authentication flows (when added)
- Complex multi-layer interactions

### Testing Rules
1. **Every new production feature must include tests**
2. **Tests must run in isolation** (no shared state)
3. **Tests must be fast** (unit tests < 100ms, integration tests < 5s)
4. **Tests must be deterministic** (same input → same output)
5. **Use meaningful test names** that describe the scenario

### Test Naming Convention
```csharp
[Fact]
public void MethodName_Scenario_ExpectedBehavior()
{
    // Arrange
    
    // Act
    
    // Assert
}
```

Example:
```csharp
[Fact]
public void CreateUser_WithValidData_ShouldReturnUserId()
[Fact]
public void CreateUser_WithDuplicateEmail_ShouldThrowException()
```

## Current Test Coverage

### Unit Tests
- ✅ DependencyInjection: Validates service registration

### Integration Tests
- ✅ Health endpoint: Verifies /health returns 200 OK
- ✅ Application bootstrap: Confirms app starts without errors

## Next Steps

When implementing new features:
1. Write unit tests for domain/application logic
2. Write integration tests for API endpoints
3. Ensure all tests pass before merging
4. Maintain test coverage above 80% (target)
5. When adding database functionality, implement Testcontainers strategy

## Troubleshooting

### Tests Fail with "Cannot find Program"
Ensure `Velum.Web.csproj` has:
```xml
<InternalsVisibleTo>Velum.IntegrationTests</InternalsVisibleTo>
```

And `Program.cs` includes:
```csharp
public partial class Program { }
```

### Integration Tests Timeout
Increase timeout in test attribute:
```csharp
[Fact(Timeout = 30000)] // 30 seconds
```

### Port Conflicts
WebApplicationFactory automatically assigns random ports, but if conflicts occur:
```csharp
var client = _factory.WithWebHostBuilder(builder =>
{
    builder.UseUrls("http://localhost:0");
}).CreateClient();
```
