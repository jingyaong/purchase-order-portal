package com.example.purchaseorder.controller;

import com.example.purchaseorder.dto.DecisionInput;
import com.example.purchaseorder.dto.DraftInput;
import com.example.purchaseorder.dto.OrderDetail;
import com.example.purchaseorder.dto.RequestDetail;
import com.example.purchaseorder.dto.RequestPage;
import com.example.purchaseorder.dto.RequestQuery;
import com.example.purchaseorder.exception.PurchaseRequestException;
import com.example.purchaseorder.service.PurchaseRequestService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.net.URI;
import java.security.Principal;

@RestController
@RequestMapping("/api")
class PurchaseRequestController {

    private final PurchaseRequestService requests;

    PurchaseRequestController(PurchaseRequestService requests) {
        this.requests = requests;
    }

    @Operation(tags = "Requests", summary = "Search the requester's own requests or an approver's queue")
    @ApiResponse(responseCode = "200", description = "Matching page of requests", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "400", description = "Invalid filters or page settings", content = @Content)
    @GetMapping("/requests")
    RequestPage list(Principal principal,
                     @Parameter(description = "Approvers only. Select recorded decisions instead of pending submissions.")
                     @RequestParam(defaultValue = "false") boolean decided,
                     @Parameter(description = "Exact request number or part of a supplier name")
                     @RequestParam(defaultValue = "") String search,
                     @Parameter(schema = @Schema(allowableValues = {"DRAFT", "SUBMITTED", "APPROVED", "REJECTED"}))
                     @RequestParam(defaultValue = "") String status,
                     @Parameter(schema = @Schema(allowableValues = {"newest", "oldest"}))
                     @RequestParam(defaultValue = "newest") String sort,
                     @Parameter(description = "Zero-based page", schema = @Schema(minimum = "0"))
                     @RequestParam(defaultValue = "0") int page,
                     @Parameter(schema = @Schema(minimum = "1", maximum = "100"))
                     @RequestParam(defaultValue = "10") int size) {
        return requests.list(principal.getName(), new RequestQuery(decided, search.strip(), status, sort, page, size));
    }

    @Operation(tags = "Requests", summary = "Read a request, its items and its history")
    @ApiResponse(responseCode = "200", description = "Request details", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "Request missing or invisible to this account", content = @Content)
    @GetMapping("/requests/{id}")
    RequestDetail get(Principal principal, @PathVariable long id) {
        return requests.get(principal.getName(), id);
    }

    @Operation(tags = "Requests", summary = "Create a draft as a requester")
    @ApiResponse(responseCode = "201", description = "Draft created", useReturnTypeSchema = true,
            headers = @Header(name = "Location", description = "Path to the saved draft", schema = @Schema(type = "string")))
    @ApiResponse(responseCode = "400", description = "Invalid supplier or line items", content = @Content)
    @PostMapping("/requests")
    ResponseEntity<RequestDetail> create(
            Principal principal, @RequestBody DraftInput draft) {
        var created = requests.create(principal.getName(), draft);
        return ResponseEntity.created(URI.create("/api/requests/" + created.summary().id())).body(created);
    }

    @Operation(tags = "Requests", summary = "Replace your draft and its line items")
    @ApiResponse(responseCode = "200", description = "Saved draft", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "400", description = "Invalid supplier or line items", content = @Content)
    @ApiResponse(responseCode = "404", description = "Request missing or owned by another requester", content = @Content)
    @ApiResponse(responseCode = "409", description = "Only drafts can be edited", content = @Content)
    @PutMapping("/requests/{id}")
    RequestDetail update(
            Principal principal, @PathVariable long id, @RequestBody DraftInput draft) {
        return requests.update(principal.getName(), id, draft);
    }

    @Operation(tags = "Requests", summary = "Delete your draft and its line items")
    @ApiResponse(responseCode = "204", description = "Draft deleted", content = @Content)
    @ApiResponse(responseCode = "404", description = "Request missing or owned by another requester", content = @Content)
    @ApiResponse(responseCode = "409", description = "Only drafts can be deleted", content = @Content)
    @DeleteMapping("/requests/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteDraft(Principal principal, @PathVariable long id) {
        requests.deleteDraft(principal.getName(), id);
    }

    @Operation(tags = "Approval workflow", summary = "Submit your draft for approval")
    @ApiResponse(responseCode = "200", description = "Submitted request", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "400", description = "At least one line item is required", content = @Content)
    @ApiResponse(responseCode = "404", description = "Request missing or owned by another requester", content = @Content)
    @ApiResponse(responseCode = "409", description = "Request already decided", content = @Content)
    @PostMapping("/requests/{id}/submit")
    RequestDetail submit(Principal principal, @PathVariable long id) {
        return requests.submit(principal.getName(), id);
    }

    @Operation(tags = "Approval workflow", summary = "Approve or reject a submission as an approver",
            description = "Approval issues one purchase order. An identical retry returns the existing decision.")
    @ApiResponse(responseCode = "200", description = "Decision and order reference, if approved", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "400", description = "Choose APPROVE or REJECT and include a note", content = @Content)
    @ApiResponse(responseCode = "404", description = "Request missing or still a draft", content = @Content)
    @ApiResponse(responseCode = "409", description = "A different decision was recorded", content = @Content)
    @PostMapping("/requests/{id}/decision")
    RequestDetail decide(
            Principal principal, @PathVariable long id, @RequestBody DecisionInput input) {
        return requests.decide(principal.getName(), id, input);
    }

    @Operation(tags = "Approval workflow", summary = "Read an issued order using its purchaseOrderId")
    @ApiResponse(responseCode = "200", description = "Issued purchase order", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "Order missing or invisible to this account", content = @Content)
    @GetMapping("/purchase-orders/{id}")
    OrderDetail getOrder(Principal principal, @PathVariable long id) {
        return requests.getOrder(principal.getName(), id);
    }

    @ExceptionHandler(PurchaseRequestException.class)
    ProblemDetail requestError(PurchaseRequestException exception) {
        HttpStatus status = switch (exception.reason()) {
            case INVALID_INPUT -> HttpStatus.BAD_REQUEST;
            case FORBIDDEN -> HttpStatus.FORBIDDEN;
            case NOT_FOUND -> HttpStatus.NOT_FOUND;
            case CONFLICT -> HttpStatus.CONFLICT;
        };
        return ProblemDetail.forStatusAndDetail(status, exception.getMessage());
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ProblemDetail invalidParameter(MethodArgumentTypeMismatchException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Invalid value for " + exception.getName() + ".");
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ProblemDetail invalidPayload() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                "The submitted values are invalid. Check the form and try again.");
    }
}
