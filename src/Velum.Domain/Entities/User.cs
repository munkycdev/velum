namespace Velum.Domain.Entities;

public class User
{
    public int UserId { get; set; }
    public required string ExternalSubject { get; set; }
    public DateTime CreatedAt { get; set; }
}
