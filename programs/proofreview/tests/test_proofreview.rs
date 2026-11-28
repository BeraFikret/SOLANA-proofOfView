use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

struct Env {
    svm: LiteSVM,
    program_id: Pubkey,
    authority: Keypair,
    moderator: Keypair,
    attester: Keypair,
    relayer: Keypair,
    merchant: Pubkey,
    product: Pubkey,
}

fn send(
    svm: &mut LiteSVM,
    ix: Instruction,
    payer: &Keypair,
    extra: &[&Keypair],
) -> Result<(), String> {
    svm.expire_blockhash();
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &blockhash);
    let mut signers: Vec<&Keypair> = vec![payer];
    signers.extend_from_slice(extra);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &signers[..]).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e))
}

fn setup() -> Env {
    let program_id = proofreview::id();
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/proofreview.so"
    ));
    svm.add_program(program_id, bytes).unwrap();

    let authority = Keypair::new();
    let moderator = Keypair::new();
    let attester = Keypair::new();
    let relayer = Keypair::new();
    for k in [&authority, &moderator, &relayer] {
        svm.airdrop(&k.pubkey(), 1_000_000_000).unwrap();
    }

    let merchant = Pubkey::find_program_address(
        &[b"merchant", authority.pubkey().as_ref()],
        &program_id,
    )
    .0;
    let product_id_hash = [7u8; 32];
    let product = Pubkey::find_program_address(
        &[b"product", merchant.as_ref(), product_id_hash.as_ref()],
        &program_id,
    )
    .0;

    let ix = Instruction::new_with_bytes(
        program_id,
        &proofreview::instruction::InitializeMerchant {
            moderator: moderator.pubkey(),
            attester: attester.pubkey(),
        }
        .data(),
        proofreview::accounts::InitializeMerchant {
            authority: authority.pubkey(),
            merchant,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut svm, ix, &authority, &[]).expect("initialize_merchant");

    let ix = Instruction::new_with_bytes(
        program_id,
        &proofreview::instruction::RegisterProduct { product_id_hash }.data(),
        proofreview::accounts::RegisterProduct {
            authority: authority.pubkey(),
            merchant,
            product_stats: product,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut svm, ix, &authority, &[]).expect("register_product");

    Env { svm, program_id, authority, moderator, attester, relayer, merchant, product }
}

fn review_pda(env: &Env, order_ref: [u8; 32]) -> Pubkey {
    Pubkey::find_program_address(
        &[b"review", env.product.as_ref(), order_ref.as_ref()],
        &env.program_id,
    )
    .0
}

fn submit(
    env: &mut Env,
    order_ref: [u8; 32],
    rating: u8,
    tags: u32,
    attester: &Keypair,
) -> Result<(), String> {
    let review = review_pda(env, order_ref);
    let ix = Instruction::new_with_bytes(
        env.program_id,
        &proofreview::instruction::SubmitReview {
            _order_ref: order_ref,
            rating,
            tags_bitmask: tags,
            comment_hash: [9u8; 32],
        }
        .data(),
        proofreview::accounts::SubmitReview {
            fee_payer: env.relayer.pubkey(),
            attester: attester.pubkey(),
            merchant: env.merchant,
            product_stats: env.product,
            review,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, ix, &env.relayer, &[attester])
}

fn redact(env: &mut Env, order_ref: [u8; 32], reason: u8, moderator: &Keypair) -> Result<(), String> {
    let review = review_pda(env, order_ref);
    let ix = Instruction::new_with_bytes(
        env.program_id,
        &proofreview::instruction::RedactReview { reason }.data(),
        proofreview::accounts::RedactReview {
            moderator: moderator.pubkey(),
            merchant: env.merchant,
            product_stats: env.product,
            review,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, ix, moderator, &[])
}

fn stats(env: &Env) -> proofreview::ProductStats {
    let acc = env.svm.get_account(&env.product).unwrap();
    let mut data: &[u8] = &acc.data;
    proofreview::ProductStats::try_deserialize(&mut data).unwrap()
}

fn review_of(env: &Env, order_ref: [u8; 32]) -> proofreview::ReviewAccount {
    let acc = env.svm.get_account(&review_pda(env, order_ref)).unwrap();
    let mut data: &[u8] = &acc.data;
    proofreview::ReviewAccount::try_deserialize(&mut data).unwrap()
}

fn expect_err(res: Result<(), String>, needle: &str) {
    let err = res.expect_err("islem reddedilmeliydi");
    assert!(err.contains(needle), "beklenen '{needle}' hatada yok: {err}");
}

#[test]
fn valid_review_is_written() {
    let mut env = setup();
    let att = Keypair::try_from(env.attester.to_bytes().as_slice()).unwrap();
    submit(&mut env, [1u8; 32], 4, 0b101, &att).unwrap();
    let s = stats(&env);
    assert_eq!(s.rating_counts, [0, 0, 0, 1, 0]);
    assert_eq!(s.total_reviews, 1);
    let r = review_of(&env, [1u8; 32]);
    assert_eq!(r.rating, 4);
    assert_eq!(r.tags_bitmask, 0b101);
    assert!(r.status == proofreview::ReviewStatus::Active);
}

#[test]
fn wrong_attester_rejected() {
    let mut env = setup();
    let fake = Keypair::new();
    expect_err(submit(&mut env, [1u8; 32], 5, 0, &fake), "ConstraintHasOne");
    assert_eq!(stats(&env).total_reviews, 0);
}

#[test]
fn duplicate_order_rejected() {
    let mut env = setup();
    let att = Keypair::try_from(env.attester.to_bytes().as_slice()).unwrap();
    submit(&mut env, [2u8; 32], 5, 0, &att).unwrap();
    expect_err(submit(&mut env, [2u8; 32], 1, 0, &att), "already in use");
    assert_eq!(stats(&env).total_reviews, 1);
}

#[test]
fn invalid_rating_rejected() {
    let mut env = setup();
    let att = Keypair::try_from(env.attester.to_bytes().as_slice()).unwrap();
    expect_err(submit(&mut env, [3u8; 32], 0, 0, &att), "InvalidRating");
    expect_err(submit(&mut env, [4u8; 32], 6, 0, &att), "InvalidRating");
}

#[test]
fn invalid_tag_bit_rejected() {
    let mut env = setup();
    let att = Keypair::try_from(env.attester.to_bytes().as_slice()).unwrap();
    expect_err(submit(&mut env, [5u8; 32], 3, 1 << 16, &att), "InvalidTags");
}

#[test]
fn redact_keeps_rating_and_counts_redaction() {
    let mut env = setup();
    let att = Keypair::try_from(env.attester.to_bytes().as_slice()).unwrap();
    let md = Keypair::try_from(env.moderator.to_bytes().as_slice()).unwrap();
    submit(&mut env, [6u8; 32], 1, 0, &att).unwrap();
    redact(&mut env, [6u8; 32], 1, &md).unwrap();
    let s = stats(&env);
    assert_eq!(s.rating_counts, [1, 0, 0, 0, 0]);
    assert_eq!(s.redacted_counts, [1, 0, 0, 0, 0]);
    assert_eq!(s.total_reviews, 1);
    let r = review_of(&env, [6u8; 32]);
    assert!(r.status == proofreview::ReviewStatus::Redacted);
    assert_eq!(r.redaction_reason, 1);
    assert_eq!(r.rating, 1);
}

#[test]
fn double_redact_rejected() {
    let mut env = setup();
    let att = Keypair::try_from(env.attester.to_bytes().as_slice()).unwrap();
    let md = Keypair::try_from(env.moderator.to_bytes().as_slice()).unwrap();
    submit(&mut env, [7u8; 32], 2, 0, &att).unwrap();
    redact(&mut env, [7u8; 32], 1, &md).unwrap();
    expect_err(redact(&mut env, [7u8; 32], 1, &md), "AlreadyRedacted");
    assert_eq!(stats(&env).redacted_counts, [0, 1, 0, 0, 0]);
}

#[test]
fn wrong_moderator_rejected() {
    let mut env = setup();
    let att = Keypair::try_from(env.attester.to_bytes().as_slice()).unwrap();
    submit(&mut env, [8u8; 32], 3, 0, &att).unwrap();
    let fake = Keypair::new();
    env.svm.airdrop(&fake.pubkey(), 1_000_000_000).unwrap();
    expect_err(redact(&mut env, [8u8; 32], 1, &fake), "ConstraintHasOne");
    let _ = &env.authority;
}
