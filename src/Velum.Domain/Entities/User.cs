namespace Velum.Domain.Entities;

public class User
{
    public Guid UserId { get; set; }
    public required string ExternalSubject { get; set; }
    public DateTime CreatedAt { get; set; }

    // Navigation
    public ICollection<Conversation> Conversations { get; set; } = [];
}
