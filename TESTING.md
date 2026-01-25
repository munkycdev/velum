# Velum Testing Infrastructure

## Overview

Velum maintains comprehensive test coverage with **184 tests** across unit and integration test suites. All tests must pass before any change is considered complete (see `AGENTS.md`).

## Test Projects

### 1. Velum.UnitTests
Location: `tests/Velum.UnitTests`

**Purpose**: Fast, isolated tests for business logic in Domain, Application, and Infrastructure layers.

**Stack**:
- xUnit
- Shouldly (fluent assertions)
- NSubstitute (mocking)
- Microsoft.EntityFrameworkCore.InMemory
- Microsoft.NET.Test.Sdk
- coverlet.collector (code coverage)

**Test Categories** (130 tests):
- **Domain Tests**: Entity behavior, immutability, validation, domain events
  - `ConversationTests` — Conversation entity, nullable title, domain event raising
  - `MessageTests` — Message entity, roles, immutability enforcement
  - `ConversationSummaryTests` — Summary entity, status transitions, versioning
  - `SummarizationJobTests` — Job state machine, retry logic, status transitions, duration tracking
  - `DomainEventTests` — Domain events creation, clearing, properties
- **Repository Tests**: Data access patterns, event emission
  - `ConversationRepositoryTests` — CRUD operations, user scoping, message sequencing, domain event dispatch
  - `SummaryRepositoryTests` — Summary CRUD, versioning, invalidation, history retrieval
  - `SummarizationJobRepositoryTests` — Job creation, claiming, stale reclamation, cleanup
- **Service Tests**: Business logic orchestration
  - `ConversationServiceTests` — Service layer, AI context assembly
  - `SummarizationJobQueueTests` — Job deduplication, existing job handling
  - `RegenerationGuardrailsTests` — Rate limiting, duplicate detection
  - `MessageSelectionStrategyTests` — Message selection logic
  - `UserServiceTests` — User resolution
- **Infrastructure Tests**: DI, configuration, logging
  - `LogEventIdTests` — Event ID uniqueness and range validation

**Run Command**:
```powershell
Set-Location Z:\repos\velum
dotnet test tests/Velum.UnitTests/Velum.UnitTests.csproj
```

### 2. Velum.IntegrationTests
Location: `tests/Velum.IntegrationTests`

**Purpose**: End-to-end tests that verify the entire application stack via HTTP requests.

**Stack**:
- xUnit
- Shouldly (fluent assertions)
- Microsoft.AspNetCore.Mvc.Testing (WebApplicationFactory)
- Testcontainers.MsSql (SQL Server containers)
- Microsoft.NET.Test.Sdk
- coverlet.collector (code coverage)

**Test Categories** (54 tests):
- **Authentication Tests**: User resolution, identity
  - `AuthenticationIntegrationTests` — Auth flows, user creation
  - `UserResolutionTests` — Middleware, subject mapping
- **API Tests**: Full HTTP request/response cycles
  - `ConversationsApiTests` — Complete conversations API coverage
  - `SummariesApiTests` — Summary retrieval, history, regeneration endpoints, rate limiting
  - `WebApplicationTests` — Application bootstrap
- **Persistence Tests**: Metadata and tracking
  - Operational metadata persistence (job duration, summary job reference, regeneration timestamps)
- **Services Tests**: Cross-cutting concerns
  - Regeneration guardrails integration (rate limits, duplicate detection)

**Custom Test Infrastructure**:
- `VelumWebApplicationFactory` — Configured with test auth handler and Testcontainers SQL Server
- `CustomWebApplicationFactory` — Alternative factory for isolated scenarios
- `TestAuthHandler` — Mock authentication via `X-Test-Subject` header

**Run Command**:
```powershell
Set-Location Z:\repos\velum
dotnet test tests/Velum.IntegrationTests/Velum.IntegrationTests.csproj
```

## Running Tests

### Run All Tests
```powershell
Set-Location Z:\repos\velum
dotnet test Velum.sln
```

### Run with Verbose Output
```powershell
dotnet test Velum.sln --logger "console;verbosity=detailed"
```

### Run Tests with Code Coverage
```powershell
dotnet test --collect:"XPlat Code Coverage"
```

### Run Specific Test Class
```powershell
dotnet test --filter "FullyQualifiedName~ConversationsApiTests"
```

### Run Specific Test Method
```powershell
dotnet test --filter "FullyQualifiedName~CreateConversation_WithTitle_ReturnsCreatedConversation"
```

## Database Strategy

### Integration Tests: Testcontainers SQL Server
Integration tests use `Testcontainers.MsSql` to spin up real SQL Server instances in Docker containers. This provides production-like database behavior.

**Benefits**:
- ✅ Real SQL Server engine (same as production)
- ✅ FK constraints enforced
- ✅ Filtered unique indexes work correctly
- ✅ Accurate transaction behavior
- ✅ Automatic container cleanup

**Requirements**:
- Docker Desktop must be running
- First test run may take longer (image pull)

### Unit Tests: In-Memory Database
Unit tests use `Microsoft.EntityFrameworkCore.InMemory` for fast, isolated test execution.

**Tradeoffs**:
- ✅ Fast test execution
- ✅ No external dependencies
- ✅ Automatic isolation between tests
- ⚠️ Does not enforce FK constraints
- ⚠️ Does not support `ExecuteUpdateAsync`/`ExecuteDeleteAsync`
- ⚠️ Different engine than production SQL Server

**Mitigation**: Repository tests that require bulk operations use traditional EF patterns that work with both providers.

## Test Authentication

Integration tests use a custom `TestAuthHandler` that authenticates requests based on the `X-Test-Subject` header:

```csharp
// Authenticated request
client.DefaultRequestHeaders.Add("X-Test-Subject", "auth0|test-user-123");

// Unauthenticated request (no header)
var unauthenticatedClient = _factory.CreateClient();
```

## Test Guidelines

### When to Write Unit Tests
- Domain entity behavior and invariants
- Repository operations (using in-memory database)
- Service layer business logic
- Validation and error handling
- State machine transitions (e.g., SummarizationJob)
- Deduplication and rate limiting logic

### When to Write Integration Tests
- API endpoint behavior (all HTTP verbs)
- User scoping enforcement
- Authentication/authorization flows
- Database persistence verification
- End-to-end feature flows
- Background job integration

### Test Naming Convention
```csharp
[Fact]
public async Task MethodName_Scenario_ExpectedBehavior()
{
    // Arrange
    
    // Act
    
    // Assert
}
```

Examples:
```csharp
[Fact]
public async Task CreateConversation_WithTitle_ReturnsCreatedConversation()

[Fact]
public async Task GetConversation_OtherUsersConversation_Returns404()

[Fact]
public void Message_ThrowsOnContentModification_AfterInitialization()

[Fact]
public async Task EnqueueAsync_ReturnsExistingJob_WhenPendingJobExists()
```

### Testing Rules (from AGENTS.md)

1. **Tests are created at all places that make sense**
2. **All tests must pass before declaring completion**
3. **Bugfixes must include a test that would have failed before the fix**
4. **New features must include happy path and at least one failure case**
5. **No TODOs as substitutes for tests**

## Current Test Coverage Summary

| Category | Test Count | Description |
|----------|------------|-------------|
| Domain | 37 | Entity behavior, immutability, roles, domain events, job state machine |
| Repository | 28 | CRUD, user scoping, message ordering, event emission, summary versioning |
| Service | 30 | Business logic, AI context assembly, job deduplication, guardrails, message selection |
| Infrastructure | 7 | DI, configuration, logging event IDs |
| API Integration | 38 | Full HTTP request/response cycles, rate limiting |
| Auth Integration | 13 | User resolution, authentication |
| Persistence Integration | 3 | Metadata persistence |
| Services Integration | 3 | Regeneration guardrails |
| **Total** | **184** | All passing ✅ |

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

### JSON Deserialization Errors in Integration Tests
Usually indicates the API returned HTML (error page) instead of JSON. Check:
1. Route is correct
2. Authentication header is present
3. Request body is valid

### Tests Pass Locally but Fail in CI
- Ensure no hardcoded paths or timestamps
- Use `Guid.NewGuid()` for test isolation
- Avoid `Task.Delay()` for timing (use proper async patterns)
- Ensure Docker is available in CI environment

### In-Memory Database Limitations
The in-memory provider doesn't support:
- `ExecuteUpdateAsync` / `ExecuteDeleteAsync`
- Foreign key constraint enforcement
- Filtered unique indexes

Repository implementations use patterns compatible with both providers. Design tests to verify behavior via API responses, not database state.

### Docker/Testcontainers Issues
If integration tests fail with Docker errors:
1. Ensure Docker Desktop is running
2. Check Docker has sufficient resources allocated
3. Try `docker system prune` to clean up old containers
4. Verify SQL Server image can be pulled: `docker pull mcr.microsoft.com/mssql/server:2022-latest`
