package com.example.purchaseorder;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.security.Principal;
import java.util.List;

@RestController
@RequestMapping("/api")
class PurchaseRequestController {

    private final PurchaseRequestService requests;

    PurchaseRequestController(PurchaseRequestService requests) {
        this.requests = requests;
    }

    @GetMapping("/requests")
    List<PurchaseRequestService.RequestSummary> list(Principal principal, @RequestParam(defaultValue = "false") boolean decided) {
        return requests.list(principal.getName(), decided);
    }

    @GetMapping("/requests/{id}")
    PurchaseRequestService.RequestDetail get(Principal principal, @PathVariable long id) {
        return requests.get(principal.getName(), id);
    }

    @PostMapping("/requests")
    ResponseEntity<PurchaseRequestService.RequestDetail> create(
            Principal principal, @RequestBody PurchaseRequestService.DraftInput draft) {
        var created = requests.create(principal.getName(), draft);
        return ResponseEntity.created(URI.create("/api/requests/" + created.summary().id())).body(created);
    }

    @PutMapping("/requests/{id}")
    PurchaseRequestService.RequestDetail update(
            Principal principal, @PathVariable long id, @RequestBody PurchaseRequestService.DraftInput draft) {
        return requests.update(principal.getName(), id, draft);
    }

    @PostMapping("/requests/{id}/submit")
    PurchaseRequestService.RequestDetail submit(Principal principal, @PathVariable long id) {
        return requests.submit(principal.getName(), id);
    }

    @PostMapping("/requests/{id}/decision")
    PurchaseRequestService.RequestDetail decide(
            Principal principal, @PathVariable long id, @RequestBody PurchaseRequestService.DecisionInput input) {
        return requests.decide(principal.getName(), id, input);
    }

    @GetMapping("/purchase-orders/{id}")
    PurchaseRequestService.OrderDetail getOrder(Principal principal, @PathVariable long id) {
        return requests.getOrder(principal.getName(), id);
    }

    @ExceptionHandler(ResponseStatusException.class)
    ProblemDetail requestError(ResponseStatusException exception) {
        return exception.getBody();
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ProblemDetail invalidPayload() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                "The submitted values are invalid. Check the form and try again.");
    }
}
