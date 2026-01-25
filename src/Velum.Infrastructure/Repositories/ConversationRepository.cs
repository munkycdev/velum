using Microsoft.EntityFrameworkCore;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;

namespace Velum.Infrastructure.Repositories;

public class ConversationRepository : IConversationRepository
{
    private readonly VelumDbContext _context;
    private readonly IDomainEventDispatcher _eventDispatcher;

    public ConversationRepository(VelumDbContext context, IDomainEventDispatcher eventDispatcher)
    {
        _context = context;
        _eventDispatcher = eventDispatcher;
    }

    public async Task<Conversation> CreateAsync(Guid userId, string? title, CancellationToken cancellationToken = default)
    {
        // Use domain factory method which raises ConversationCreatedEvent
        var conversation = Conversation.Create(userId, title);

        _context.Conversations.Add(conversation);
        await _context.SaveChangesAsync(cancellationToken);

        // Dispatch events after successful persistence
        await DispatchAndClearEventsAsync(conversation, cancellationToken);

        return conversation;
    }

    public async Task<Conversation?> GetByIdAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken = default)
    {
        return await _context.Conversations
            .Where(c => c.ConversationId == conversationId && c.UserId == userId)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Conversation>> GetRecentAsync(Guid userId, int limit = 20, CancellationToken cancellationToken = default)
    {
        return await _context.Conversations
            .Where(c => c.UserId == userId)
            .OrderByDescending(c => c.UpdatedAt)
            .Take(limit)
            .ToListAsync(cancellationToken);
    }

    public async Task UpdateTitleAsync(Guid conversationId, Guid userId, string? newTitle, CancellationToken cancellationToken = default)
    {
        var conversation = await GetByIdAsync(conversationId, userId, cancellationToken)
            ?? throw new InvalidOperationException($"Conversation {conversationId} not found for user.");

        conversation.Title = newTitle;
        conversation.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync(cancellationToken);
    }

    public async Task DeleteAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken = default)
    {
        var conversation = await GetByIdAsync(conversationId, userId, cancellationToken)
            ?? throw new InvalidOperationException($"Conversation {conversationId} not found for user.");

        _context.Conversations.Remove(conversation);
        await _context.SaveChangesAsync(cancellationToken);
    }

    public async Task<Message> AddMessageAsync(Guid conversationId, Guid userId, MessageRole role, string content, CancellationToken cancellationToken = default)
    {
        // Verify conversation exists and belongs to user
        var conversation = await GetByIdAsync(conversationId, userId, cancellationToken)
            ?? throw new InvalidOperationException($"Conversation {conversationId} not found for user.");

        // Get next sequence number
        var maxSequence = await _context.Messages
            .Where(m => m.ConversationId == conversationId)
            .MaxAsync(m => (int?)m.SequenceNumber, cancellationToken) ?? 0;

        // Use domain method which raises MessageAppendedEvent
        // Note: This adds to conversation.Messages and updates UpdatedAt
        var message = conversation.AddMessage(maxSequence + 1, role, content);

        // Explicitly track the message since the Messages collection wasn't loaded
        _context.Messages.Add(message);

        await _context.SaveChangesAsync(cancellationToken);

        // Dispatch events after successful persistence
        await DispatchAndClearEventsAsync(conversation, cancellationToken);

        // Mark as initialized after persistence to enforce immutability
        message.MarkAsInitialized();

        return message;
    }

    public async Task<IReadOnlyList<Message>> GetMessagesAsync(Guid conversationId, Guid userId, int? skip = null, int? take = null, CancellationToken cancellationToken = default)
    {
        // Verify access
        var conversation = await GetByIdAsync(conversationId, userId, cancellationToken)
            ?? throw new InvalidOperationException($"Conversation {conversationId} not found for user.");

        var query = _context.Messages
            .Where(m => m.ConversationId == conversationId)
            .OrderBy(m => m.SequenceNumber);

        if (skip.HasValue)
            query = (IOrderedQueryable<Message>)query.Skip(skip.Value);

        if (take.HasValue)
            query = (IOrderedQueryable<Message>)query.Take(take.Value);

        var messages = await query.ToListAsync(cancellationToken);
        
        // Mark all retrieved messages as initialized
        foreach (var message in messages)
        {
            message.MarkAsInitialized();
        }

        return messages;
    }

    public async Task<IReadOnlyList<Message>> GetRecentMessagesAsync(Guid conversationId, Guid userId, int count, CancellationToken cancellationToken = default)
    {
        // Verify access
        var conversation = await GetByIdAsync(conversationId, userId, cancellationToken)
            ?? throw new InvalidOperationException($"Conversation {conversationId} not found for user.");

        // Get the most recent messages, then reverse to get chronological order
        var messages = await _context.Messages
            .Where(m => m.ConversationId == conversationId)
            .OrderByDescending(m => m.SequenceNumber)
            .Take(count)
            .ToListAsync(cancellationToken);

        messages.Reverse();
        
        // Mark all retrieved messages as initialized
        foreach (var message in messages)
        {
            message.MarkAsInitialized();
        }

        return messages;
    }

    public async Task<IReadOnlyList<Guid>> GetAllMessageIdsAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken = default)
    {
        // Verify access
        var conversation = await GetByIdAsync(conversationId, userId, cancellationToken)
            ?? throw new InvalidOperationException($"Conversation {conversationId} not found for user.");

        return await _context.Messages
            .Where(m => m.ConversationId == conversationId)
            .OrderBy(m => m.SequenceNumber)
            .Select(m => m.MessageId)
            .ToListAsync(cancellationToken);
    }
    
    public async Task RecordRegenerationRequestAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken = default)
    {
        var conversation = await _context.Conversations
            .FirstOrDefaultAsync(c => c.ConversationId == conversationId && c.UserId == userId, cancellationToken);

        if (conversation is null)
        {
            throw new InvalidOperationException($"Conversation {conversationId} not found for user.");
        }

        conversation.RecordRegenerationRequest();
        await _context.SaveChangesAsync(cancellationToken);
    }

    /// <summary>
    /// Dispatches pending domain events and clears them from the aggregate.
    /// </summary>
    private async Task DispatchAndClearEventsAsync(Conversation conversation, CancellationToken cancellationToken)
    {
        if (conversation.DomainEvents.Count > 0)
        {
            await _eventDispatcher.DispatchAsync(conversation.DomainEvents, cancellationToken);
            conversation.ClearDomainEvents();
        }
    }
}
