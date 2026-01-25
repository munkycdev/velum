namespace Velum.Application.Services;

public class UserContext
{
    private Guid? _userId;

    public Guid UserId
    {
        get
        {
            if (!_userId.HasValue)
            {
                throw new InvalidOperationException("UserId has not been set. Ensure the user is authenticated.");
            }
            return _userId.Value;
        }
    }

    public bool IsResolved => _userId.HasValue;
    public bool IsAuthenticated => _userId.HasValue && _userId.Value != Guid.Empty;

    public void SetUserId(Guid userId)
    {
        if (userId == Guid.Empty)
        {
            throw new ArgumentException("UserId cannot be an empty GUID.", nameof(userId));
        }
        _userId = userId;
    }
}
