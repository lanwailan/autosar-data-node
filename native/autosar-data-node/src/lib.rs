use autosar_data::{check_buffer, AutosarDataError, AutosarModel};
use napi::bindgen_prelude::*;
use napi_derive::napi;
use serde::Serialize;

#[derive(Serialize)]
struct NativeParseResult {
    filename: String,
    strict: bool,
    elements: Vec<NativeElement>,
    warnings: Vec<String>,
}

#[derive(Serialize)]
struct NativeElement {
    depth: usize,
    element_name: String,
    item_name: Option<String>,
    path: Option<String>,
    character_data: Option<String>,
    attributes: Vec<NativeAttribute>,
}

#[derive(Serialize)]
struct NativeAttribute {
    name: String,
    value: String,
}

#[napi]
pub fn check_arxml_buffer(content: String) -> Result<bool> {
    Ok(check_buffer(content.as_bytes()))
}

#[napi]
pub fn parse_arxml(content: String, filename: String, strict: Option<bool>) -> Result<String> {
    let strict = strict.unwrap_or(false);
    let model = AutosarModel::new();
    let (_file, warnings) = model
        .load_buffer(content.as_bytes(), &filename, strict)
        .map_err(to_napi_error)?;

    let elements = model
        .elements_dfs()
        .map(|(depth, element)| {
            let attributes = element
                .attributes()
                .map(|attribute| NativeAttribute {
                    name: attribute.attrname.to_string(),
                    value: attribute.content.to_string(),
                })
                .collect();

            NativeElement {
                depth,
                element_name: element.element_name().to_string(),
                item_name: element.item_name(),
                path: element.path().ok(),
                character_data: element
                    .character_data()
                    .and_then(|character_data| character_data.string_value()),
                attributes,
            }
        })
        .collect();

    let result = NativeParseResult {
        filename,
        strict,
        elements,
        warnings: warnings.into_iter().map(|warning| warning.to_string()).collect(),
    };

    serde_json::to_string(&result).map_err(|error| Error::from_reason(error.to_string()))
}

fn to_napi_error(error: AutosarDataError) -> Error {
    Error::from_reason(error.to_string())
}
