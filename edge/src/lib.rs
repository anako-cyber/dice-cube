mod api;
mod arena;
mod chat_media;
mod engine;

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "env")]
extern "C" {
    fn rung_random(ptr: *mut u8, length: usize);
    fn rung_now_ms() -> f64;
}
#[cfg(target_arch = "wasm32")]
fn browser_random(buffer: &mut [u8]) -> Result<(), getrandom::Error> {
    unsafe { rung_random(buffer.as_mut_ptr(), buffer.len()) };
    Ok(())
}
#[cfg(target_arch = "wasm32")]
getrandom::register_custom_getrandom!(browser_random);

// Ownership contract: JavaScript creates/consumes exact boxed byte slices.
// All calls are synchronous, and no secrets or room state persist in the Wasm instance.
#[no_mangle]
pub extern "C" fn allocate(length: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; length].into_boxed_slice()) as *mut u8
}
#[no_mangle]
pub unsafe extern "C" fn release(ptr: *mut u8, length: usize) {
    if !ptr.is_null() {
        drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(
            ptr, length,
        )))
    }
}
#[no_mangle]
pub unsafe extern "C" fn process(ptr: *mut u8, length: usize) -> u64 {
    let input = Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, length));
    let response = match serde_json::from_slice::<api::Request>(&input) {
        Ok(req) => serde_json::to_vec(&api::dispatch(req)).unwrap_or_else(|_| {
            b"{\"status\":500,\"body\":{\"error\":\"Serialization failed\"}}".to_vec()
        }),
        Err(_) => b"{\"status\":422,\"body\":{\"error\":\"Invalid request\"}}".to_vec(),
    };
    let len = response.len();
    let out = Box::into_raw(response.into_boxed_slice()) as *mut u8;
    ((len as u64) << 32) | (out as u32 as u64)
}
