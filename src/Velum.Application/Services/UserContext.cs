namespace Velum.Application.Services;

public class UserContext
{
    private int? _userId;

    public int UserId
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
    public bool IsAuthenticated => _userId.HasValue && _userId.Value > 0;

    public void SetUserId(int userId)
    {
        if (userId <= 0)
        {
            throw new ArgumentException("UserId must be greater than 0.", nameof(userId));
        }
        _userId = userId;
    }
}
