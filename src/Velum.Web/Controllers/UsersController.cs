using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Velum.Application.DTOs;
using Velum.Application.Services;

namespace Velum.Web.Controllers;

/// <summary>
/// User-related endpoints.
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
[Produces("application/json")]
public class UsersController : ControllerBase
{
    private readonly UserContext _userContext;

    public UsersController(UserContext userContext)
    {
        _userContext = userContext;
    }

    /// <summary>
    /// Returns the current authenticated user's information.
    /// </summary>
    /// <returns>Current user details.</returns>
    [HttpGet("me")]
    [ProducesResponseType(typeof(CurrentUserResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public IActionResult GetCurrentUser()
    {
        return Ok(new CurrentUserResponse(_userContext.UserId));
    }
}
