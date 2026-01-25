using Microsoft.EntityFrameworkCore;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;

namespace Velum.Infrastructure.Repositories;

public class SummaryRepository : ISummaryRepository
{
    private readonly VelumDbContext _context;

    public SummaryRepository(VelumDbContext context)
    {
        _context = context;
    }

    public async Task<ConversationSummary?> GetCurrentSummaryAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        // Verify the conversation belongs to this user
        var conversationExists = await _context.Conversations
            .AnyAsync(c => c.ConversationId == conversationId && c.UserId == userId, cancellationToken);

        if (!conversationExists)
        {
            throw new InvalidOperationException($"Conversation {conversationId} not found for user.");
        }

        var summary = await _context.ConversationSummaries
            .Include(s => s.MessageReferences)
            .Where(s => s.ConversationId == conversationId && s.Status == SummaryStatus.Current)
            .FirstOrDefaultAsync(cancellationToken);

        return summary;
    }

    public async Task<IReadOnlyList<ConversationSummary>> GetSummaryHistoryAsync(
        Guid conversationId,
        Guid userId,
        int? limit = null,
        CancellationToken cancellationToken = default)
    {
        // Verify the conversation belongs to this user
        var conversationExists = await _context.Conversations
            .AnyAsync(c => c.ConversationId == conversationId && c.UserId == userId, cancellationToken);

        if (!conversationExists)
        {
            throw new InvalidOperationException($"Conversation {conversationId} not found for user.");
        }

        var query = _context.ConversationSummaries
            .Include(s => s.MessageReferences)
            .Where(s => s.ConversationId == conversationId)
            .OrderByDescending(s => s.Version);

        if (limit.HasValue)
        {
            query = (IOrderedQueryable<ConversationSummary>)query.Take(limit.Value);
        }

        return await query.ToListAsync(cancellationToken);
    }

    public async Task<int> GetNextVersionAsync(
        Guid conversationId,
        CancellationToken cancellationToken = default)
    {
        var maxVersion = await _context.ConversationSummaries
            .Where(s => s.ConversationId == conversationId)
            .MaxAsync(s => (int?)s.Version, cancellationToken) ?? 0;

        return maxVersion + 1;
    }

    public async Task<ConversationSummary> CreateSummaryAsync(
        Guid conversationId,
        Guid userId,
        string content,
        string modelIdentifier,
        IReadOnlyList<Guid> sourceMessageIds,
        Guid? jobId = null,
        CancellationToken cancellationToken = default)
    {
        // Verify the conversation belongs to this user
        var conversationExists = await _context.Conversations
            .AnyAsync(c => c.ConversationId == conversationId && c.UserId == userId, cancellationToken);

        if (!conversationExists)
        {
            throw new InvalidOperationException($"Conversation {conversationId} not found for user.");
        }

        // Supersede any existing current summary
        var existingCurrent = await _context.ConversationSummaries
            .Where(s => s.ConversationId == conversationId && s.Status == SummaryStatus.Current)
            .FirstOrDefaultAsync(cancellationToken);

        if (existingCurrent != null)
        {
            existingCurrent.MarkSuperseded();
        }

        // Get next version
        var nextVersion = await GetNextVersionAsync(conversationId, cancellationToken);

        // Create new summary using domain factory
        var summary = ConversationSummary.Create(
            conversationId,
            content,
            modelIdentifier,
            nextVersion,
            sourceMessageIds,
            jobId);

        _context.ConversationSummaries.Add(summary);

        // EF Core should automatically add the message references since they're part of the aggregate
        // But we need to explicitly add them since MessageReferences is a read-only collection
        foreach (var reference in summary.MessageReferences)
        {
            _context.SummaryMessageReferences.Add(reference);
        }

        await _context.SaveChangesAsync(cancellationToken);

        return summary;
    }

    public async Task<ConversationSummary?> InvalidateCurrentSummaryAsync(
        Guid conversationId,
        Guid userId,
        string reason,
        CancellationToken cancellationToken = default)
    {
        // Verify the conversation belongs to this user
        var conversationExists = await _context.Conversations
            .AnyAsync(c => c.ConversationId == conversationId && c.UserId == userId, cancellationToken);

        if (!conversationExists)
        {
            throw new InvalidOperationException($"Conversation {conversationId} not found for user.");
        }

        var currentSummary = await _context.ConversationSummaries
            .Where(s => s.ConversationId == conversationId && s.Status == SummaryStatus.Current)
            .FirstOrDefaultAsync(cancellationToken);

        if (currentSummary == null)
        {
            return null;
        }

        currentSummary.Invalidate(reason);
        await _context.SaveChangesAsync(cancellationToken);

        return currentSummary;
    }

    public async Task<IReadOnlyList<ConversationSummary>> GetSummariesReferencingMessageAsync(
        Guid messageId,
        CancellationToken cancellationToken = default)
    {
        return await _context.ConversationSummaries
            .Include(s => s.MessageReferences)
            .Where(s => s.MessageReferences.Any(r => r.MessageId == messageId))
            .ToListAsync(cancellationToken);
    }
}
