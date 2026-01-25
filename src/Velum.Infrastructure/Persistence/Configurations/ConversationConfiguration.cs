using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Velum.Domain.Entities;

namespace Velum.Infrastructure.Persistence.Configurations;

public class ConversationConfiguration : IEntityTypeConfiguration<Conversation>
{
    public void Configure(EntityTypeBuilder<Conversation> builder)
    {
        builder.HasKey(c => c.ConversationId);

        builder.Property(c => c.Title)
            .IsRequired(false)
            .HasMaxLength(500);

        builder.Property(c => c.CreatedAt)
            .IsRequired();

        builder.Property(c => c.UpdatedAt)
            .IsRequired();
        
        builder.Property(c => c.LastRegenerationRequestedAtUtc);

        builder.HasOne(c => c.User)
            .WithMany(u => u.Conversations)
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        // Ignore domain events - these are transient and not persisted
        builder.Ignore(c => c.DomainEvents);

        builder.HasIndex(c => c.UserId);
        builder.HasIndex(c => new { c.UserId, c.UpdatedAt });
    }
}
