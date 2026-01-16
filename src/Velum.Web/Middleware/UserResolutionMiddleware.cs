using System.Security.Claims;
using Velum.Application.Interfaces;
using Velum.Application.Services;

namespace Velum.Web.Middleware;

public class UserResolutionMiddleware
{
    private readonly RequestDelegate _next;

    public UserResolutionMiddleware(RequestDelegate next)
    {
        _next = next;
    }

    public async Task InvokeAsync(HttpContext context, IUserService userService, UserContext userContext)
    {
        if (context.User?.Identity?.IsAuthenticated == true)
        {
            var sub = context.User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                      ?? context.User.FindFirst("sub")?.Value;

            if (!string.IsNullOrEmpty(sub))
            {
                var userId = await userService.GetOrCreateUserAsync(sub, context.RequestAborted);
                userContext.SetUserId(userId);
            }
        }

        await _next(context);
    }
}
