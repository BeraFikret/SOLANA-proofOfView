use anchor_lang::prelude::*;

declare_id!("DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo");

pub const ALLOWED_TAGS_MASK: u32 = 0x0000_FFFF;

#[program]
pub mod proofreview {
    use super::*;

    pub fn initialize_merchant(
        ctx: Context<InitializeMerchant>,
        moderator: Pubkey,
        attester: Pubkey,
    ) -> Result<()> {
        let m = &mut ctx.accounts.merchant;
        m.authority = ctx.accounts.authority.key();
        m.moderator = moderator;
        m.attester = attester;
        m.bump = ctx.bumps.merchant;
        Ok(())
    }

    pub fn register_product(
        ctx: Context<RegisterProduct>,
        product_id_hash: [u8; 32],
    ) -> Result<()> {
        let p = &mut ctx.accounts.product_stats;
        p.merchant = ctx.accounts.merchant.key();
        p.product_id_hash = product_id_hash;
        p.rating_counts = [0; 5];
        p.redacted_counts = [0; 5];
        p.total_reviews = 0;
        p.bump = ctx.bumps.product_stats;
        Ok(())
    }

    pub fn submit_review(
        ctx: Context<SubmitReview>,
        _order_ref: [u8; 32],
        rating: u8,
        tags_bitmask: u32,
        comment_hash: [u8; 32],
    ) -> Result<()> {
        require!((1..=5).contains(&rating), ReviewError::InvalidRating);
        require!(tags_bitmask & !ALLOWED_TAGS_MASK == 0, ReviewError::InvalidTags);

        let r = &mut ctx.accounts.review;
        r.product = ctx.accounts.product_stats.key();
        r.rating = rating;
        r.tags_bitmask = tags_bitmask;
        r.comment_hash = comment_hash;
        r.status = ReviewStatus::Active;
        r.redaction_reason = 0;
        r.created_at = Clock::get()?.unix_timestamp;
        r.redacted_at = 0;
        r.bump = ctx.bumps.review;

        let s = &mut ctx.accounts.product_stats;
        let i = (rating - 1) as usize;
        s.rating_counts[i] = s.rating_counts[i]
            .checked_add(1)
            .ok_or(ReviewError::Overflow)?;
        s.total_reviews = s
            .total_reviews
            .checked_add(1)
            .ok_or(ReviewError::Overflow)?;
        Ok(())
    }

    pub fn redact_review(ctx: Context<RedactReview>, reason: u8) -> Result<()> {
        require!((1..=3).contains(&reason), ReviewError::InvalidReason);

        let r = &mut ctx.accounts.review;
        require!(r.status == ReviewStatus::Active, ReviewError::AlreadyRedacted);
        r.status = ReviewStatus::Redacted;
        r.redaction_reason = reason;
        r.redacted_at = Clock::get()?.unix_timestamp;

        let s = &mut ctx.accounts.product_stats;
        let i = (r.rating - 1) as usize;
        s.redacted_counts[i] = s.redacted_counts[i]
            .checked_add(1)
            .ok_or(ReviewError::Overflow)?;
        Ok(())
    }
}

// ---------- Hesaplar (zincirdeki kayıtlar) ----------

#[account]
#[derive(InitSpace)]
pub struct MerchantConfig {
    pub authority: Pubkey,
    pub moderator: Pubkey,
    pub attester: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct ProductStats {
    pub merchant: Pubkey,
    pub product_id_hash: [u8; 32],
    pub rating_counts: [u32; 5],
    pub redacted_counts: [u32; 5],
    pub total_reviews: u32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct ReviewAccount {
    pub product: Pubkey,
    pub rating: u8,
    pub tags_bitmask: u32,
    pub comment_hash: [u8; 32],
    pub status: ReviewStatus,
    pub redaction_reason: u8,
    pub created_at: i64,
    pub redacted_at: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum ReviewStatus {
    Active,
    Redacted,
}

// ---------- Talimatların gerektirdiği hesaplar ve kurallar ----------

#[derive(Accounts)]
pub struct InitializeMerchant<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + MerchantConfig::INIT_SPACE,
        seeds = [b"merchant", authority.key().as_ref()],
        bump
    )]
    pub merchant: Account<'info, MerchantConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(product_id_hash: [u8; 32])]
pub struct RegisterProduct<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        seeds = [b"merchant", authority.key().as_ref()],
        bump = merchant.bump,
        has_one = authority
    )]
    pub merchant: Account<'info, MerchantConfig>,
    #[account(
        init,
        payer = authority,
        space = 8 + ProductStats::INIT_SPACE,
        seeds = [b"product", merchant.key().as_ref(), product_id_hash.as_ref()],
        bump
    )]
    pub product_stats: Account<'info, ProductStats>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(order_ref: [u8; 32])]
pub struct SubmitReview<'info> {
    #[account(mut)]
    pub fee_payer: Signer<'info>,
    pub attester: Signer<'info>,
    #[account(
        seeds = [b"merchant", merchant.authority.as_ref()],
        bump = merchant.bump,
        has_one = attester
    )]
    pub merchant: Account<'info, MerchantConfig>,
    #[account(
        mut,
        has_one = merchant,
        seeds = [b"product", merchant.key().as_ref(), product_stats.product_id_hash.as_ref()],
        bump = product_stats.bump
    )]
    pub product_stats: Account<'info, ProductStats>,
    #[account(
        init,
        payer = fee_payer,
        space = 8 + ReviewAccount::INIT_SPACE,
        seeds = [b"review", product_stats.key().as_ref(), order_ref.as_ref()],
        bump
    )]
    pub review: Account<'info, ReviewAccount>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RedactReview<'info> {
    pub moderator: Signer<'info>,
    #[account(
        seeds = [b"merchant", merchant.authority.as_ref()],
        bump = merchant.bump,
        has_one = moderator
    )]
    pub merchant: Account<'info, MerchantConfig>,
    #[account(
        mut,
        has_one = merchant,
        seeds = [b"product", merchant.key().as_ref(), product_stats.product_id_hash.as_ref()],
        bump = product_stats.bump
    )]
    pub product_stats: Account<'info, ProductStats>,
    #[account(
        mut,
        constraint = review.product == product_stats.key() @ ReviewError::WrongProduct
    )]
    pub review: Account<'info, ReviewAccount>,
}

#[error_code]
pub enum ReviewError {
    #[msg("rating 1..=5 olmali")]
    InvalidRating,
    #[msg("tanimsiz etiket biti")]
    InvalidTags,
    #[msg("yorum zaten kaldirilmis")]
    AlreadyRedacted,
    #[msg("redaction_reason 1..=3 olmali")]
    InvalidReason,
    #[msg("sayac tasmasi")]
    Overflow,
    #[msg("yorum bu urune ait degil")]
    WrongProduct,
}
