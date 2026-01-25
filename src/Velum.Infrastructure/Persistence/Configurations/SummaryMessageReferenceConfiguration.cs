using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Velum.Domain.Entities;

namespace Velum.Infrastructure.Persistence.Configurations;

public class SummaryMessageReferenceConfiguration : IEntityTypeConfiguration<SummaryMessageReference>
{
    public void Configure(EntityTypeBuilder<SummaryMessageReference> builder)
    {
        // Composite primary key
        builder.HasKey(r => new { r.SummaryId, r.MessageId });

        builder.Property(r => r.SequenceOrder)
            .IsRequired();

        // Relationship to Summary (configured in ConversationSummaryConfiguration)
        // Just configure the Message side here
        builder.HasOne(r => r.Message)
            .WithMany()
            .HasForeignKey(r => r.MessageId)
            .OnDelete(DeleteBehavior.Restrict); // Don't cascade delete - we want to know if messages are deleted

        // Index for finding all summaries that reference a specific message
        // Useful for invalidation queries
        builder.HasIndex(r => r.MessageId);
    }
}
